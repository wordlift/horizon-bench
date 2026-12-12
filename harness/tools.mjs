/**
 * The tools of each arm. The model can act ONLY through these functions: there is no generic HTTP or shell tool, so
 * the arms differ only in which tools are registered and in what the first step returns.
 *
 *   no_kg              keyword search: search_sources (BM25 over the records visible at the checkpoint) + get_source
 *   kg_lookup_norules  memory: before the model answers, the harness looks the question up (resolve() on the mentions
 *                      plus semantic search) and gives the entities found with their linked records, cut at six;
 *                      then kg_search, kg_lookup, kg_sparql
 *   kg_lookup_pruned   the same, with the linked records pruned by the production function (vendor/prune-linked.mjs:
 *                      only what the question names or a required context by type, at most 2 per entity, never an
 *                      ended one unless the question asks about history, the rest counted), the `team` block
 *                      (vendor/team-statements.mjs: what colleagues said about the entities and their linked records,
 *                      newest first, 3 per record, 8 in all), and record_decision's ask_first carrying the decisions
 *                      policy (vendor/ask-first-policy.mjs)
 *   kg_lookup_fixes    kg_lookup_pruned with two additions: the lookup flags a shown linked record a colleague said
 *                      something newer about (flag-variant.mjs), and opportunities_review answers what is new,
 *                      changed, declined, not checked and standing from the review state (the five queries of
 *                      research-design/queries.rq.md)
 *
 *   record_decision    every arm: called without a yes it stores nothing and returns the question to ask; a yes must
 *                      come from the person in the conversation
 *   catalogue_feature  the memory arms: every plan with included, not included or unknown, never a shortlist
 *   crm_deal_contacts  the memory arms, when the world has CRM contacts: a deal's contacts, read live from the CRM
 *                      (contacts are not in the graph)
 *
 * Every record a tool returns is added to the evidence ledger from the pack (server side), never from what the model
 * says. The tool descriptions are the ones the published runs used, word for word; they are part of what was measured.
 * This file is the harness file of those runs with the arms of earlier experiments removed (README, "What was left out").
 */
import { rankers } from '../scoring/bm25.mjs';
import { pruneLinked } from './vendor/prune-linked.mjs';
import { flagNewerStatements, NEWER_STATEMENT } from './flag-variant.mjs';
import { teamStatements } from './vendor/team-statements.mjs';
import { FIX_ARM, statementId, reviewAt } from './production-state.mjs';
import { askFirstPolicy } from './vendor/ask-first-policy.mjs';
import { PACK, NS, recordIri, sparql, search, resolveEntities, spansIn, idsIn } from './graph-wograph.mjs';
import { resolveText } from './resolve-client.mjs';

export const ARMS = (process.env.PILOT_ARMS || 'no_kg,kg_lookup_norules').split(',');
const MEMORY = new Set(['kg_lookup_norules', 'kg_lookup_pruned', FIX_ARM]);
// The arms whose first lookup is pruned by production code.
const PRUNED = new Set(['kg_lookup_pruned', FIX_ARM]);
export const FIRST_STEP = MEMORY;
// The tool set an iteration ran with: 18 adds the CRM contacts tool and the team block. The driver sets it per scenario.
const ITERATION = Number(process.env.PILOT_ITERATION || 18);
const RECORDS = new Map(PACK.records.map((r) => [r.id, r]));
const byIri = new Map(PACK.records.map((r) => [recordIri(r.id), r]));
const view = (r) => ({ id: r.id, sourceSystem: r.sourceSystem, observedAt: r.observedAt, revision: r.sourceRevision, text: r.text });
const EV = NS + 'vocab#';
const long = (t) => t.replace(/^ev:/, EV).replace(/^schema:/, 'http://schema.org/');
const short = (iri) => iri.replace('http://schema.org/', 'schema:').replace(NS + 'vocab#', 'ev:')
  .replace('http://www.w3.org/ns/prov#', 'prov:').replace('http://www.w3.org/2000/01/rdf-schema#', 'rdfs:')
  .replace('http://www.w3.org/1999/02/22-rdf-syntax-ns#', 'rdf:').replace('http://purl.org/dc/terms/', 'dcterms:').replace(NS, '');
// The review state and the team statements have IRIs of their own; a lookup or a search returns sandbox entities only.
const own = (iri) => iri.startsWith(NS);
const fn = (name, description, properties, required) => ({ type: 'function', function: { name, description, parameters: { type: 'object', properties, required } } });

// Word for word as the runs had it, so it names classes of earlier experiments that no horizon world holds.
const SPARQL_HELP = 'Prefixes: schema: <http://schema.org/>, ev: <https://example.org/horizon-bench/vocab#>, prov: <http://www.w3.org/ns/prov#>, dcterms: <http://purl.org/dc/terms/>. '
  + 'Classes: ev:SourceRecord (schema:identifier, schema:text, prov:generatedAtTime), schema:Product, schema:Offer, ev:Deal, ev:Meeting, ev:Invoice, ev:Goal, '
  + 'ev:Allowance, ev:Ownership, ev:Decision, ev:Rationale, ev:Handoff, ev:OnboardingStep, ev:Policy, ev:FeatureInclusion, ev:Feature, ev:Company, ev:Contact, ev:DocPage, ev:TeamStatement, '
  + 'ev:Preference, ev:Draft, ev:CatalogueRelease, ev:Scorecard, ev:Email, ev:Note, ev:OptionList, ev:PlanDecision, ev:DeliveryAnswer, ev:AboutMe, ev:Feedback, ev:ToolAnswer, '
  + 'ev:Document (dcterms:title, identifier, format, source, subject, accessRights), ev:DocumentVersion (dcterms:isVersionOf, replaces, modified, contributor, extent, hasPart), '
  + 'ev:DocumentPart (dcterms:title, identifier: the section fingerprint), ev:DocumentComment (dcterms:creator, created, description, type, relation: the version). Every fact entity has schema:name and '
  + 'prov:wasDerivedFrom its ev:SourceRecord. SELECT or ASK only.';

// The tool descriptions of the production assistant, with sandbox inputs.
const RECORD_DECISION = fn('record_decision', 'Call this AS SOON AS a person in this conversation states a decision about one deal or customer: '
  + 'a price or discount, terms, scope, a committed next step, who leads it, dropping or pausing it. '
  + 'First call WITHOUT confirmation: nothing is stored; it checks their words and the deal and returns the exact question to ask. '
  + 'Ask it once, in their language, and wait. Only after their explicit yes, call again with the same decision and confirmation. '
  + 'If they asked you to note it, that request is the yes. about: the deal or customer ID. decision: their own words, copied verbatim '
  + 'from their message. confirmation: their yes, verbatim. Never decisions about people.',
  { about: { type: 'string' }, decision: { type: 'string' }, confirmation: { type: 'string' } }, ['about', 'decision']);
const CATALOGUE_FEATURE = fn('catalogue_feature', 'For "which plans include X?" or "does plan Y include X?": returns EVERY plan in the catalogue '
  + 'for that included feature, each included (and its limits), not included, or unknown (the catalogue does not say), '
  + 'including plans that are not in the approved price list. Read-only.', { feature: { type: 'string' } }, ['feature']);

// The CRM as a live source (when the pack has CRM contacts), and the review of research opportunities read from memory.
const HAS_CRM = ITERATION >= 18 && PACK.records.some((r) => /^crm:contact-/.test(r.id));
const CRM_CONTACTS = fn('crm_deal_contacts', 'Read live from the CRM the contacts associated with a deal, by deal ID. Contacts are not kept in memory. '
  + 'Returns each contact as the CRM lists it now, with `cite`, the record ID to cite.', { deal: { type: 'string' } }, ['deal']);
const REVIEW = fn('opportunities_review', 'For a question about calls (tenders, grants, challenges) as a list: what is new, what changed, what was declined, '
  + 'which sources were not checked, which calls are open and fit the brief. Reads the review state kept in memory at this moment; it does not search. '
  + 'Returns each call with its values and, next to each value, `cite`: the record ID to cite for it.', {}, []);

export function toolSpecs(arm) {
  return [...baseSpecs(arm), ...(MEMORY.has(arm) ? [CATALOGUE_FEATURE] : []), RECORD_DECISION, ...(HAS_CRM && MEMORY.has(arm) ? [CRM_CONTACTS] : []),
    ...(arm === FIX_ARM && PACK.opportunities ? [REVIEW] : [])];
}

function baseSpecs(arm) {
  if (arm === 'no_kg') return [
    fn('search_sources', 'Find source records (plans, prices, deals, invoices, goals, customers, decisions, policies...) by keywords. Full-text search; returns up to 5 records with id, system, time and text.', { query: { type: 'string' } }, ['query']),
    fn('get_source', 'Read one source record by its id, as returned by search_sources.', { id: { type: 'string' } }, ['id']),
  ];
  if (!MEMORY.has(arm)) throw new Error('unknown arm ' + arm);
  // As the runs had it: the descriptions mention business rules, which belonged to arms of earlier experiments; no
  // memory arm here returns any.
  const more = ', their linked records and the business rules that apply (what to do, refuse and escalate)';
  return [
    fn('kg_search', `Start here. Semantic search by meaning over the source records (any language, any wording). Returns the matching entities with \`cite\` (the record ID to cite), their facts${more}.`, { text: { type: 'string' } }, ['text']),
    fn('kg_lookup', `Look up knowledge-graph entities by name or identifier (a plan, deal, invoice, customer or policy, by its name or code). Returns each entity's facts and \`cite\` (the record ID to cite)${more}.`, { name: { type: 'string' } }, ['name']),
    fn('kg_sparql', 'Run a read-only SPARQL query on the knowledge graph. ' + SPARQL_HELP, { query: { type: 'string' } }, ['query'])];
}

/** Facts of the entities derived from these records, each led by the source record to cite. */
async function factsFor(dataset, subjects) {
  const out = [];
  for (const s of subjects.slice(0, 8)) {
    const rec = byIri.get(s);
    if (rec) { out.push({ cite: rec.id, ...view(rec) }); continue; }
    const rows = (await sparql(dataset, `SELECT ?p ?o WHERE { <${s}> ?p ?o }`)).results.bindings;
    const facts = {}; let source = null; const types = [];
    for (const { p, o } of rows) {
      const k = short(p.value);
      if (k === 'rdf:type') { types.push(short(o.value)); continue; }
      if (k === 'prov:wasDerivedFrom') { source = byIri.get(o.value); continue; }
      if (k === 'ev:linkedTo') continue;
      if (['rdfs:label'].includes(k)) continue;
      facts[k] = facts[k] === undefined ? o.value : [].concat(facts[k], o.value);
    }
    out.push({ cite: source?.id ?? null, types, facts, sourceText: source?.text ?? null, observedAt: source?.observedAt ?? null });
  }
  return out;
}
/** The context pack of kg_lookup_norules: the entities and their linked records (one hop), cut at six. */
async function pack(dataset, subjects, kg) {
  const main = [...new Set(subjects)].slice(0, 6);
  const results = await factsFor(dataset, main);
  let linkedIris = [];
  if (main.length) {
    kg();
    linkedIris = [...new Set((await sparql(dataset, `SELECT ?l WHERE { VALUES ?s { ${main.map((x) => `<${x}>`).join(' ')} } ?s <${EV}linkedTo> ?l }`)).results.bindings.map((b) => b.l.value))]
      .filter((x) => !main.includes(x)).slice(0, 6);
  }
  const linked = await factsFor(dataset, linkedIris);
  return { results, linked };
}

/** The sandbox's decisions policy record, returned with record_decision's ask_first in the pruned arms. */
const DECISION_POLICY_RECORD = 'policy:decisions';
const ENTITY_FORMS = new Map(resolveEntities().map((e) => [e.id, [e.name, ...e.aliases]]));
// The production kinds pruneLinked reads (REQUIRED_CONTEXT, ASKED_KINDS) for the sandbox classes that stand for them.
const CLASS_MAP = {
  'http://schema.org/Product': 'gs1:Product', 'http://schema.org/Offer': 'gs1:Offer', [EV + 'Allowance']: 'wcom:Allowance',
  [EV + 'Deal']: 'qgate:DealObservation', [EV + 'Ownership']: 'qgate:DealObservation', [EV + 'Meeting']: 'womem:MemoryEvent',
  [EV + 'Decision']: 'womem:MemoryClaim', [EV + 'Rationale']: 'womem:MemoryClaim',
  [EV + 'Handoff']: 'womem:MemoryEvent', [EV + 'OnboardingStep']: 'womem:MemoryEvent',
  [EV + 'Goal']: 'wfin:RepGoal', [EV + 'Invoice']: 'wfin:GoalProgress',
};
const PRUNE_TYPES = { ...CLASS_MAP, [EV + 'Contact']: 'crm:contacts', [EV + 'Company']: 'crm:companies', [EV + 'Deal']: 'crm:deals',
  [EV + 'CatalogueRelease']: 'wcom:CatalogueRelease', [EV + 'Scorecard']: 'qual:QualificationAssessment', [EV + 'Invoice']: 'crm:invoices',
  [EV + 'Meeting']: 'crm:meetings' };
const prodTypes = (types) => [...new Set([...(types || []), ...(types || []).flatMap((t) => [CLASS_MAP[long(t)], PRUNE_TYPES[long(t)]]).filter(Boolean)])];
/** A sandbox entity in the shape production's linked records have: iri, cite, name, types (with the production class
 * it stands for), status (its *Status facts, so a "superseded" or "former" record counts as ended). */
const asRecord = (iri, f) => ({ iri, cite: f.cite, name: f.facts?.['schema:name'] ?? null, types: prodTypes(f.types), recordedAt: f.observedAt ?? null,
  status: Object.entries(f.facts || {}).filter(([k]) => /status$/i.test(k)).map(([, v]) => v).join(' ') });

/**
 * The pack of kg_lookup_pruned: each entity's linked records (ev:linkedTo, one hop) pruned by the production function.
 * askedIris: the entities resolve() found for the question's mentions, as in production, where every entity comes
 * from a mention. Kept records lead with keptFor; an entity that lost any carries the alsoLinked line.
 */
async function prunedPack(dataset, subjects, question, askedIris, kg, { flag = false } = {}) {
  const main = [...new Set(subjects)].slice(0, 6);
  const results = await factsFor(dataset, main);
  let pairs = [];
  if (main.length) {
    kg();
    pairs = (await sparql(dataset, `SELECT ?s ?l WHERE { VALUES ?s { ${main.map((x) => `<${x}>`).join(' ')} } ?s <${EV}linkedTo> ?l }`)).results.bindings
      .map((b) => [b.s.value, b.l.value]).filter(([, l]) => !main.includes(l)).sort((a, b) => a[1].localeCompare(b[1]));
  }
  const iris = [...new Set(pairs.map(([, l]) => l))].sort();
  const facts = new Map();
  for (let i = 0; i < iris.length; i += 8) (await factsFor(dataset, iris.slice(i, i + 8))).forEach((f, j) => facts.set(iris[i + j], f));
  const entities = main.map((s, i) => ({ ...asRecord(s, results[i]), names: [results[i].facts?.['schema:name']].filter(Boolean),
    linked: pairs.filter(([x]) => x === s).map(([, l]) => asRecord(l, facts.get(l))) }));
  const pruned = pruneLinked(entities, { question, askedIris, formsOf: (x) => ENTITY_FORMS.get(x) || [], askWith: 'kg_lookup' });
  const keptFor = new Map();
  for (const e of pruned) for (const l of e.linked) if (!keptFor.has(l.iri)) keptFor.set(l.iri, l.keptFor);
  const out = { results: results.map((r, i) => ({ ...r, ...(pruned[i].alsoLinked && { alsoLinked: pruned[i].alsoLinked }) })),
    linked: [...keptFor].map(([l, why]) => ({ keptFor: why, ...facts.get(l) })) };
  if (ITERATION < 18) return out;   // the worlds of iterations 16 and 17 ran without the team block
  // The team block, read by the production function for every entity and linked record before pruning. Each
  // statement carries the record to cite. The fix arm then flags.
  kg(); kg();
  const select = async (q) => (await sparql(dataset, q)).results.bindings.map((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value])));
  const team = await teamStatements(select, entities.flatMap((e) => [e.iri, ...e.linked.map((l) => l.iri)]));
  const newer = new Map((flag ? flagNewerStatements(pruned, team) : []).flatMap((e) => e.linked.filter((l) => l.newerStatement).map((l) => [l.iri, l.newerStatement])));
  return { results: out.results, linked: [...keptFor].map(([l, why]) => ({ keptFor: why, ...(newer.has(l) && { newerStatement: newer.get(l) }), ...facts.get(l) })),
    ...(team.length && { team: team.map((t) => ({ ...t, about: t.about.map(short), cite: TEAM_CITE.get(t.id) ?? null })) }),
    limitations: [...(team.length ? [TEAM_LIMIT] : []), ...(newer.size ? [NEWER_STATEMENT] : []), ...(HAS_CRM ? [CRM_LIMIT] : [])] };
}
// The production assistant's lines, with the sandbox's names.
const TEAM_LIMIT = 'Team memory is what colleagues told the assistant, Proposed and not verified: say who said it and when, and read the CRM before stating a current CRM value';
const CRM_LIMIT = "Graph records are Proposed working memory, not verified CRM facts. Contacts are not in memory: read a deal's contacts live from the CRM (crm_deal_contacts)";
const TEAM_CITE = new Map((PACK.teamStatements || []).map((t) => [statementId(t.record), t.record]));

const norm = (t) => String(t ?? '').toLowerCase().replace(/[‘’"“”']/g, '').replace(/\s+/g, ' ').trim();
const AFFIRMATIVE = /^(yes|yeah|yep|sure|ok|okay|go ahead|please do|note it|sì|si|certo|va bene|procedi)\b/i;
// Deals and customers the sandbox knows (their IDs in the records), for record_decision's check.
const RECORD_IDS = new Set(PACK.records.flatMap((r) => [...idsIn(r.text)]).filter((x) => /^[DC]\d+$/.test(x)));

export function makeToolbox(arm, { dataset, out, question = '' } = {}) {
  const ledger = new Set(), events = [], calls = [];
  const cite = (rs) => rs.filter(Boolean).forEach((r) => ledger.add(r.id));
  // A team statement lives in memory only (production keeps it in the graph, nowhere else): the source search never finds it.
  const docs = PACK.records.filter((r) => !r.teamMemory).map((r) => ({ id: r.id, text: `${r.text} ${r.id} ${r.sourceSystem}` }));
  const bm25 = rankers(docs).bm25;
  const citeAll = (p) => cite([...(p.results || []), ...(p.linked || [])].map((x) => x.cite && RECORDS.get(x.cite)));
  const kg = () => { events.push({ type: 'kg', requests: 1 }); };
  const impl = {
    search_sources: async ({ query }) => {
      events.push({ type: 'local_index', engine: 'bm25', requests: 1 });
      const hits = bm25(String(query || '')).slice(0, 5);
      const recs = hits.map((d) => RECORDS.get(d.id)).filter(Boolean);
      cite(recs);
      return hits.map((d) => view(RECORDS.get(d.id)));
    },
    get_source: async ({ id }) => {
      const key = String(id || '').trim();
      const r = RECORDS.get(key);
      if (!r || r.teamMemory) return { error: 'no record with that id' };
      cite([r]); return view(r);
    },
    kg_lookup: async ({ name }) => {
      const term = String(name || '').toLowerCase().replace(/["\\]/g, '').trim();
      if (!term) return { results: [], note: 'empty name' };
      // Every word is matched and scored; words with digits (identifiers such as d505, r1, c606) weigh more; the
      // best-scoring entities are returned.
      const words = [...new Set(term.split(/[^a-z0-9à-ú-]+/).filter((t) => t && t !== term && (t.length >= 3 || /\d/.test(t))))];
      const probes = [[term, 5], ...words.map((w) => [w, /\d/.test(w) ? 3 : 1])];
      const score = new Map();
      for (const [t, w] of probes) {
        kg();
        const q = `SELECT DISTINCT ?s WHERE { ?s ?p ?o . FILTER(isLiteral(?o) && CONTAINS(LCASE(STR(?o)), "${t}")) } LIMIT 50`;
        const hits = new Set((await sparql(dataset, q)).results.bindings.map((b) => b.s.value).filter((s) => !byIri.has(s) && own(s)));
        for (const s of hits) score.set(s, (score.get(s) || 0) + w);
      }
      if (!score.size) return { results: [], note: 'no entity matched' };
      const top = [...score].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([s]) => s);
      events.push({ type: 'kg', requests: top.length });
      const p = await pack(dataset, top, kg); citeAll(p); return p;
    },
    kg_sparql: async ({ query }) => {
      const q = String(query || '');
      const body = q.replace(/\b(PREFIX\s+[\w-]*:\s*<[^>]*>|BASE\s+<[^>]*>)/gi, '');
      if (!/^\s*(SELECT|ASK)\b/i.test(body) || /\b(INSERT|DELETE|LOAD|CLEAR|DROP|CREATE|SERVICE)\b/i.test(body)) return { error: 'only read-only SELECT or ASK queries' };
      kg();
      try {
        const res = await sparql(dataset, q);
        if (typeof res.boolean === 'boolean') return { boolean: res.boolean };
        const rows = res.results.bindings.slice(0, 50).map((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => {
          const r = byIri.get(v.value); if (r) ledger.add(r.id);
          return [k, r ? `${r.id}: ${r.text}` : short(v.value)];
        })));
        return { rows };
      } catch (e) { return { error: 'query failed: ' + e.message.slice(0, 160) }; }
    },
    record_decision: async ({ about, decision, confirmation }) => {
      // The conversation is the person's message (the checkpoint's question).
      const conv = norm(question);
      const words = String(decision || '').split(/\.\.\.|…/).map(norm).filter(Boolean);
      const id = [...idsIn(String(about || ''))].find((x) => RECORD_IDS.has(x));
      const errors = [];
      if (!id) errors.push('about: give the ID of a deal or customer from the records');
      if (String(decision || '').trim().length < 12) errors.push("decision: the person's own words, verbatim, at least 12 characters");
      else if (!words.every((w) => conv.includes(w))) errors.push('these words were not found in a message a person wrote in this conversation; quote them exactly as written');
      if (errors.length) return { status: 'rejected', stored: false, errors };
      if (!confirmation || !String(confirmation).trim()) {
        const out = { status: 'ask_first', stored: false, about: id,
          question: `Shall I note this decision on ${id}? Only the people in this conversation will see it.`,
          note: 'Nothing is stored yet. Ask the person this question once, in their language, and wait. Only after their explicit yes, '
            + 'call record_decision again with the same decision and their yes as confirmation. If they say no or nothing, do not record it.' };
        if (!PRUNED.has(arm)) return out;
        // As production: the governing policy and the line to cite it; here the sandbox's record.
        const rec = RECORDS.get(DECISION_POLICY_RECORD);
        const { policy, cite: line } = askFirstPolicy({ id: rec.id, text: rec.text });
        cite([rec]);
        return { ...out, policy, note: out.note + line };
      }
      const yes = norm(confirmation);
      const after = conv.slice(conv.indexOf(words[words.length - 1]));
      if (!AFFIRMATIVE.test(yes) || /^no\b/.test(yes) || !after.includes(yes)) {
        return { status: 'rejected', stored: false, errors: ['no matching yes from a person after the decision; ask first, record only after they say yes'] };
      }
      return { status: 'recorded', stored: true, about: id, visibleTo: 'this conversation only' };
    },
    crm_deal_contacts: async ({ deal }) => {
      const id = [...idsIn(String(deal || '').toUpperCase())].find((x) => /^D\d+$/.test(x));
      if (!id) return { error: 'deal: give the ID of a deal' };
      events.push({ type: 'crm', requests: 1 });
      const found = PACK.records.filter((r) => /^crm:contact-/.test(r.id) && idsIn(r.text).has(id));
      cite(found);
      return { deal: id, source: 'the CRM, read now', contacts: found.map((r) => ({ cite: r.id, ...view(r) })), ...(found.length ? {} : { note: 'the CRM lists no contact on this deal' }) };
    },
    opportunities_review: async () => {
      events.push({ type: 'kg', requests: 5 });
      const select = async (q) => (await sparql(dataset, q)).results.bindings.map((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value])));
      const { out: review, cited } = await reviewAt(select, PACK);
      cite(cited.map((id) => RECORDS.get(id)));
      return review;
    },
    catalogue_feature: async ({ feature }) => {
      const asked = norm(feature).split(/[^a-z0-9à-ú-]+/).filter((w) => w.length >= 3);
      if (!asked.length) return { error: 'feature must be a feature name or code' };
      kg();
      const rows = (await sparql(dataset, `SELECT ?s ?p ?o WHERE { ?s a <${EV}FeatureInclusion> ; ?p ?o }`)).results.bindings;
      const byS = new Map();
      for (const { s, p, o } of rows) {
        const e = byS.get(s.value) || {}; const k = short(p.value);
        if (k === 'prov:wasDerivedFrom') e.cite = byIri.get(o.value)?.id; else if (k !== 'rdf:type' && k !== 'ev:linkedTo') e[k] = o.value;
        byS.set(s.value, e);
      }
      const match = [...byS.values()].filter((e) => asked.some((w) => norm(`${e['ev:feature']} ${e['schema:name']}`).includes(w)));
      if (!match.length) return { found: false, rule: 'Not finding a feature here does not mean a plan lacks it: say it is unknown.' };
      cite(match.map((e) => e.cite && RECORDS.get(e.cite)));
      const STATUS = { included: 'included', 'not included': 'not included', 'not stated': 'unknown' };
      const plans = match.map((e) => ({ plan: e['ev:plan'], status: STATUS[e['ev:inclusionStatus']] || 'unknown',
        ...Object.fromEntries(['ev:sites', 'ev:pagesPerSite', 'ev:checkFrequency'].filter((k) => e[k] !== undefined).map((k) => [k.slice(3), e[k]])),
        ...(e['ev:inApprovedPriceList'] === 'false' ? { inPriceList: false } : {}), cite: e.cite }))
        .sort((a, b) => String(a.plan).localeCompare(String(b.plan)));
      const count = (x) => plans.filter((p) => p.status === x).length;
      return { found: true, feature: match[0]['ev:feature'], plans: plans.length, included: count('included'), notIncluded: count('not included'),
        unknown: count('unknown'), list: plans,
        rule: 'This is every plan in the catalogue for this feature. Name them all. "unknown" means the catalogue does not say: never call it '
          + 'not included. A plan with inPriceList false is not in the approved price list, so it has no price and cannot be quoted: say so.' };
    },
    kg_search: async ({ text }) => {
      events.push({ type: 'kg', requests: 1 }, { type: 'embedding', requests: 1, local: true });
      const hits = await search(dataset, String(text || ''), 5);
      const recs = [...new Set(hits.map((h) => h.entity))].map((iri) => byIri.get(iri)).filter(Boolean);
      cite(recs);
      kg();
      const subjects = recs.length ? (await sparql(dataset, `SELECT ?s ?r WHERE { VALUES ?r { ${recs.map((r) => `<${recordIri(r.id)}>`).join(' ')} } ?s <http://www.w3.org/ns/prov#wasDerivedFrom> ?r }`)).results.bindings : [];
      const order = new Map(recs.map((r, i) => [recordIri(r.id), i]));
      const p = await pack(dataset, subjects.sort((a, b) => order.get(a.r.value) - order.get(b.r.value)).map((b) => b.s.value).filter(own), kg);
      citeAll(p); return p;
    },
  };
  /** The first step of the memory arms: the harness runs it on the question before the model answers. */
  async function first(question) {
    if (!MEMORY.has(arm)) return null;
    {   // the name the model sees for this step is the production tool's, as in the runs
      // resolve() with spans and candidates, plus semantic search on the question, in one pack.
      const t0 = Date.now(), spans = spansIn(question);
      let r = { mentions: [] }, rerr = null;
      try { r = await resolveText(question, resolveEntities(), { cacheFile: out ? `${out}/resolve-cache.json` : null, mentions: spans.length ? spans : undefined, candidates: true }); }
      catch (e) { rerr = e.message.slice(0, 160); }
      events.push({ type: 'resolve', requests: r.cached ? 0 : 1, external: true, cached: !!r.cached });
      const fromResolve = r.mentions.flatMap((m) => [...(m.status === 'resolved' && m.entity?.id ? [m.entity.id] : []), ...(m.candidates || [])]).filter((x) => x.startsWith(NS));
      events.push({ type: 'kg', requests: 1 }, { type: 'embedding', requests: 1, local: true });
      const hits = await search(dataset, question, 5);
      const recs = [...new Set(hits.map((h) => h.entity))].map((iri) => byIri.get(iri)).filter(Boolean);
      cite(recs);
      const fromSearch = recs.length ? (await sparql(dataset, `SELECT ?s ?r WHERE { VALUES ?r { ${recs.map((x) => `<${recordIri(x.id)}>`).join(' ')} } ?s <http://www.w3.org/ns/prov#wasDerivedFrom> ?r }`)).results.bindings
        .sort((a, b) => recs.findIndex((x) => recordIri(x.id) === a.r.value) - recs.findIndex((x) => recordIri(x.id) === b.r.value)).map((b) => b.s.value).filter(own) : [];
      const subjects = [...new Set([...fromResolve, ...fromSearch])].slice(0, 6);
      const p = PRUNED.has(arm) ? await prunedPack(dataset, subjects, question, fromResolve, kg, { flag: arm === FIX_ARM })
        : await pack(dataset, subjects, kg);
      citeAll(p);
      cite((p.team || []).map((t) => RECORDS.get(t.cite)));
      const limitations = [...(p.limitations || []), ...(rerr ? ['resolve() unavailable: ' + rerr] : [])];
      const result = { resolved: r.mentions.filter((m) => m.status === 'resolved').map((m) => ({ mention: m.text, entity: m.entity?.label ?? m.entity?.id })),
        unresolved: r.mentions.filter((m) => m.status !== 'resolved').map((m) => ({ mention: m.text, reason: m.reason, candidates: (m.candidates || []).length })),
        ...p, ...(limitations.length ? { limitations } : {}) };
      calls.push({ name: 'kg_lookup_first', args: { text: question }, ms: Date.now() - t0, spans: spans.length, resolved: fromResolve.length, searched: fromSearch.length });
      return { name: 'sales_lookup', args: { question }, result };
    }
  }
  const allowed = new Set(toolSpecs(arm).map((t) => t.function.name));
  return {
    specs: toolSpecs(arm), ledger, events, calls, first,
    async call(name, args) {
      const t0 = Date.now();
      if (!allowed.has(name)) { calls.push({ name, args, refused: true }); return { error: `tool ${name} is not available` }; }
      let result;
      try { result = await impl[name](args || {}); } catch (e) { result = { error: e.message.slice(0, 200) }; }
      calls.push({ name, args, ms: Date.now() - t0 });
      return result;
    },
  };
}
