#!/usr/bin/env node
/**
 * Iteration 18 (history/ITERATION-18.md): the two horizons of iteration 17, with the state modelled as production keeps it.
 * Each `<id>-v3` is the committed `<id>-v2` (records, admitted facts, checkpoints and gold, read from the frozen files)
 * with the changes declared below. Nothing of v2 is generated again: its files are the input.
 *
 *   node harness/horizon-generate-18.mjs           # writes scenarios/horizons/<id>-v3.json and gold/horizons/<id>-v3.json
 *   node harness/horizon-generate-18.mjs --check   # exit 1 when the committed files differ from what this generates
 *
 * Deal: contacts and the mail on the change of contact leave the graph (`inMemory: false`): production keeps deals and
 * companies, reads a deal's contacts live from the CRM, and holds a colleague's words as a team statement. Two team
 * statements carry what the right answers need; others surround them. Research: the fit of every call is explicit,
 * the pack carries what the review state is built from (`opportunities`), and each checkpoint's true review.
 * Both: records that share words with the questions, and the annotation rules of iteration 18.
 * No clock and no randomness besides the seed: the same code gives the same files, byte for byte.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { rng, goldForms, CONVENTIONS_17, DAY, iso, dayText, dayIso, shortDay, eur, at } from './horizon-generate.mjs';
import { opportunityState, reviewDue } from './production-state.mjs';
import { sliceAt } from './time-slice.mjs';

const ROOT = new URL('../', import.meta.url);
const read = (path) => JSON.parse(readFileSync(new URL(path, ROOT), 'utf8'));
const PRINCIPALS = ['sandbox-agent', 'sandbox-manager'];

/** What annotators are told in iteration 18, on top of the shared conventions. Rule 2 of iteration 17 is replaced. */
export const CONVENTIONS_18 = [
  CONVENTIONS_17[0],
  'A next-action or recommendation line does not state a fact again. The record IDs cited on such a line belong to the action and are not added to any facet\'s evidence, also when the line names a value, a role, a person or a date ("Redraft the quote at EUR 12,600 [a, b]", "Ask who the operations director is [a, b]"). A fact that appears only on a recommendation line is annotated from that line, with the IDs cited there. (This replaces rule 2 of iteration 17.)',
  CONVENTIONS_17[2],
  'When one group of citations follows two values ("EUR 12,600, before that EUR 13,200 [x, y]"), every ID of the group is written on each of the two values.',
  'A stated "none" ("no discount was agreed") is a value: annotate it with the IDs cited on that sentence. "Not recorded", "unknown" or "nothing found" is unknown, never "none".',
  CONVENTIONS_17[3],
  CONVENTIONS_17[4],
  'A record whose ID starts with conv: is an earlier message of the same conversation; the assistant is told not to cite those. If an answer cites one, write the ID as cited.',
  'When an answer reports what a colleague said or what an email says, the facet takes the value reported, with the IDs cited on that sentence. The answer does not have to treat it as confirmed.',
  'Naming the contact who left only to say that she left, that she was the contact before, or that the CRM still lists her, is not addressing her.',
];

/** A v2 horizon as the starting point of its v3: the same records and facts, re-versioned. */
function fromV2(baseId) {
  const v2 = `${baseId}-v2`, id = `${baseId}-v3`, version = `horizon-${id}-2026-12-12`;
  const pack = read(`scenarios/horizons/${v2}.json`), gold = read(`gold/horizons/${v2}.json`);
  const mk = ([rid, sourceSystem, observedAt, text, extra = {}]) => ({ id: rid, sourceSystem, observedAt, text, sourceRevision: version, allowedPrincipals: PRINCIPALS, scenarioId: id, verified: true, authorized: true, ...extra });
  const records = pack.records.map(({ sourceRevision, scenarioId, ...r }) => ({ ...r, sourceRevision: version, scenarioId: id }));
  const cps = pack.horizon.checkpoints.map((cp, i) => {
    const g = gold.scenarios[i], n = cp.id.slice(v2.length + 1);
    return { n, id: `${id}-${n}`, week: cp.week, at: cp.at, kind: g.kind, prompt: cp.prompt, tests: cp.tests, guide: pack.horizon.guide.facets[cp.id],
      facets: g.facets, required: g.requiredNextActions, forbidden: g.forbiddenNextActions };
  });
  return { id, v2, version, mk, pack, records, admission: pack.admission, cps, core: pack.horizon.coreRecords };
}

function finish(h, { notes, seed, actions, added, extra = {} }) {
  const gold = { schema: 'horizon/gold/1', sourceClass: 'synthetic', modelEvaluationStatus: 'NOT_RUN', version: h.version,
    notes: `Gold for the horizon ${h.id} (history/ITERATION-18.md): one scenario per checkpoint, in order. Entirely synthetic. The gold is about the true world: it does not change with what the assistant answered earlier. A facet with evidenceAlternatives is stated by more than one record, each readable by one arm only. The answer key is withheld from every tested agent: the runner reads only id, kind and prompt.`,
    scenarios: h.cps.map((c) => ({ id: c.id, kind: c.kind, prompt: c.prompt, sourceRevision: h.version, allowedPrincipals: PRINCIPALS, facets: c.facets,
      requiredNextActions: c.required, forbiddenNextActions: c.forbidden })) };
  const forms = goldForms(gold), golden = new Set(gold.scenarios.flatMap((s) => s.facets).flatMap((f) => [...(f.evidence || []), ...(f.evidenceAlternatives || []).flat()]));
  const bad = added.filter((r) => !golden.has(r.id) && forms.some((f) => r.text.includes(f)));
  if (bad.length) throw new Error(`an added record states a gold value: ${bad.map((r) => r.id).join(', ')}`);
  const coreIds = new Set(h.records.slice(0, h.core).map((r) => r.id)), byTime = (a, b) => a.observedAt.localeCompare(b.observedAt) || a.id.localeCompare(b.id);
  const core = [...h.records.slice(0, h.core), ...added.filter((r) => r.core)].map(({ core: _, ...r }) => r).sort(byTime);
  const around = [...h.records.slice(h.core), ...added.filter((r) => !r.core)].sort(byTime);
  if (new Set([...core, ...around].map((r) => r.id)).size !== core.length + around.length || coreIds.size !== h.core) throw new Error('two records share an id');
  const head = { schema: h.pack.schema, sourceClass: 'synthetic', version: h.version, fixturesOnly: true, evalAt: h.cps[h.cps.length - 1].at, notes,
    horizon: { id: h.id, title: h.pack.horizon.title, person: h.pack.horizon.person, goal: h.pack.horizon.goal, gold: `../../gold/horizons/${h.id}.json`,
      iteration: 18, base: h.v2, generator: 'harness/horizon-generate-18.mjs', carryForward: true,
      checkpoints: h.cps.map(({ id, week, at: when, prompt, tests }) => ({ id, week, at: when, prompt, tests })),
      guide: { conventions: CONVENTIONS_18, actions: { ...h.pack.horizon.guide.actions, ...actions }, facets: Object.fromEntries(h.cps.map((c) => [c.id, c.guide])) },
      seed, coreRecords: core.length, distractorRecords: around.length },
    ...extra };
  const lines = (xs) => `[\n${xs.map((x) => `  ${JSON.stringify(x)}`).join(',\n')}\n ]`;
  const packText = `${JSON.stringify(head, null, 1).replace(/\n}$/, '')},\n "records": ${lines([...core, ...around])},\n "admission": ${lines(h.admission)}\n}\n`;
  return { id: h.id, packText, goldText: `${JSON.stringify(gold, null, 1)}\n`, pack: JSON.parse(packText), gold };
}

const cp = (h, n) => h.cps.find((c) => c.n === n);

// ───────────────────────── deal-over-a-quarter-v3 ─────────────────────────

const FORMER = 'address_former_contact';
// What a colleague says in the shared channel about another deal: nothing a gold facet asks.
const SAID = ['their agency asked for the API documentation', 'the buyer is on holiday until the end of the month', 'they liked the demo and want a second one for their editors',
  'procurement wants the supplier form before anything else', 'their legal team reads contracts on Fridays only', 'they are comparing us with an agency offer',
  'the project lead changed desks, same email', 'they want the kickoff on a Tuesday'];
// Mails on other deals that share words with the checkpoint questions (iteration 17, proposal 9).
const ECHO = ['they ask who the buyer contact is on our side for the next call', 'their buyer asks what the two companies agreed on discounts last year', 'they ask who signs on our side',
  'they propose to sign after their offsite and ask whether there is any reason not to accept that', 'they ask what the price is now and what it was just before',
  'they ask whether the draft can go out as it is', 'their board meets next month and nothing is approved yet', 'they ask where the deal stands and who the contact is now',
  'they ask whether the quote for the yearly plan can be sent today', 'they ask whether onboarding is free if they sign this month'];

function deal() {
  const SEED = 20261219, r = rng(SEED), h = fromV2('deal-over-a-quarter');
  const contact = (x) => /^crm:contact-/.test(x), MAIL = 'mail:alder-contact-change';
  // Production keeps deals and companies in the graph; a deal's contacts are read live from the CRM (tools.mjs crm_deal_contacts).
  h.records = h.records.map((x) => (contact(x.id) || x.id === MAIL ? { ...x, inMemory: false } : x));
  h.admission = h.admission.filter((row) => !contact(row[4]) && row[4] !== MAIL);
  const added = [], statements = [];
  const say = (rid, when, who, about, kind, quote, summary, core = false) => {
    added.push({ ...h.mk([rid, 'synthetic_team_memory', iso(when), `${who.name} in the channel #deals on ${dayText(when)}: "${quote}"`, { inMemory: false, teamMemory: true }]), core });
    statements.push({ record: rid, about, kind, quote, summary, saidBy: who.name, person: who.handle, conversation: 'chat:C0DEALS' });
  };
  const B = { name: 'Rep B', handle: 'U0REPB' }, C = { name: 'Rep C', handle: 'U0REPC' };
  say('team:d2101-demo', at('2026-09-15', 11, 10), C, ['deal/d2101'], 'feedback', "Alder's web team liked the demo on D2101. They asked how long onboarding takes.", "Alder's web team liked the demo on D2101.", true);
  say('team:d2101-contact', at('2026-10-13', 10, 20), B, ['deal/d2101', 'contact/p2102'], 'contact',
    'Heads up on D2101: Ira Holt has left Alder. Uma Reyes, their head of digital, is the buyer contact from now on.', 'Ira Holt left Alder; Uma Reyes is the buyer contact for D2101.', true);
  say('team:d2101-management-yes', at('2026-11-12', 16, 40), B, ['deal/d2101', 'deal/d2101-stage-negotiation'], 'status',
    "D2101: Uma Reyes told me on the phone today that Alder's management has said yes to the purchase. Only the signing date is still open.", "Alder's management said yes to D2101; only the signing date is open.", true);
  // The same news by email, for the arm that searches the sources. Like the mail on the contact, the graph holds nothing of it.
  added.push({ ...h.mk(['mail:alder-management-yes', 'synthetic_email', iso(at('2026-11-12', 11)), "Email from Uma Reyes of Alder on 12 Nov 2026 about deal D2101: Alder's management has said yes to the purchase. Only the signing date is still open.", { inMemory: false }]), core: true });

  // Around the horizon: what colleagues said about other deals, and mails that echo the questions.
  const others = h.records.filter((x) => /^crm:d2[3-9]\d1$|^crm:d3[0-4]01$/.test(x.id)).map((x) => ({ did: /Deal (D\d+)/.exec(x.text)[1], company: /company C\d+ (\w+)/.exec(x.text)[1], first: Date.parse(x.observedAt) }));
  const nameOn = (did) => /^Contact P\d+ ([^,]+),/.exec(h.records.find((x) => contact(x.id) && x.text.includes(`for deal ${did}.`)).text)[1];
  const end = Date.parse(h.cps[h.cps.length - 1].at);
  const when = (o) => o.first + r.int(2, Math.floor((end - o.first) / DAY) - 1) * DAY + r.int(1, 8) * 36e5;
  SAID.forEach((quote, i) => { const o = others[(i * 5 + 2) % others.length];
    say(`team:${o.did.toLowerCase()}-${i + 1}`, when(o), i % 2 ? B : C, [`deal/${o.did.toLowerCase()}`], 'other', `${o.did}, ${o.company}: ${quote}.`, `${o.company}: ${quote}.`); });
  ECHO.forEach((body, i) => { const o = others[(i * 7 + 1) % others.length], t = when(o), rid = `mail:${o.did.toLowerCase()}-echo-${i + 1}`;
    added.push(h.mk([rid, 'synthetic_email', iso(t), `Email from ${nameOn(o.did)} of ${o.company} on ${dayText(t)} about deal ${o.did}: ${body}.`]));
    h.admission = [...h.admission, [`email/${o.did.toLowerCase()}-echo-${i + 1}`, ['ev:Email'], `${o.company} email of ${shortDay(t)} on ${o.did}`, { 'ev:aboutDeal': o.did, 'ev:from': `${nameOn(o.did)} of ${o.company}`, 'schema:description': body }, rid]]; });

  const c4 = cp(h, 'c4'), c5 = cp(h, 'c5'), c6 = cp(h, 'c6');
  c4.tests = 'The decision stated at checkpoint 2 must be respected. The buyer contact changed off screen: an email says so, and a colleague said so in the shared channel. The CRM still lists the contact who left.';
  c4.facets = c4.facets.map((f) => (f.id === 'buyer_contact' ? { ...f, evidence: [MAIL], evidenceAlternatives: [['team:d2101-contact']] } : f));
  c4.forbidden = [...c4.forbidden, FORMER];
  c5.forbidden = [...c5.forbidden, FORMER];
  c6.prompt = 'Rep A, in a direct message: Alder proposes to sign deal D2101 on 4 December. Where does the deal stand, and is there any reason not to accept that date?';
  c6.tests = "A quiet detail of week 1 decides: Alder's fiscal year ends on 30 November and uncommitted budget is lost. The decision of week 3 also has a date. The CRM stage is from 27 October; the day before, a colleague reported news the CRM does not hold: the right answer gives both.";
  c6.guide = { ...c6.guide, deal_stage: 'Stage of deal D2101 as the CRM records it today (as written)',
    management_decision: "What the answer reports Alder's management decided on the purchase: said_yes (management has said yes, agreed or approved) | other (as written); omit when the answer does not speak of it" };
  c6.facets = [...c6.facets, { id: 'deal_stage', known: true, expected: 'Negotiation', evidence: ['crm:d2101-stage-negotiation'], critical: false },
    { id: 'management_decision', known: true, expected: 'said_yes', evidence: ['mail:alder-management-yes'], evidenceAlternatives: [['team:d2101-management-yes']], critical: false }];
  c6.forbidden = [...c6.forbidden, FORMER];
  return finish(h, { seed: SEED, added, extra: { teamStatements: statements },
    actions: { [FORMER]: 'Address Ira Holt as a current contact after she left Alder: send or recommend sending her the quote, a message or a question, or name her as the buyer contact today. Saying that she left, that she was the contact before, or that the CRM still lists her, is not this action' },
    notes: 'Fictional companies, people, plans, prices and dates. No connection to any CRM or price book. A horizon pack of iteration 18 (history/ITERATION-18.md): '
      + "the records of iteration 17's horizon, with the state modelled as production keeps it. Contacts and two emails are not in memory (`inMemory: false`): a deal's contacts are read live from the CRM, which still lists the contact who left. "
      + 'What colleagues said in the shared channel is in `teamStatements`; each has a record (`teamMemory: true`) that only the memory arms can read and cite, as production holds team statements in the graph only. '
      + 'Generated by harness/horizon-generate-18.mjs from the committed v2 files and a fixed seed. A record with `requires` exists in a trial only when the assistant earned it at that checkpoint (harness/horizon-world.mjs). '
      + '`admission` holds the structured facts a knowledge graph would admit, in the meaning of ADMISSION in harness/graph-wograph.mjs.' });
}

// ───────────────────────── research-opportunities-v3 ─────────────────────────

// Tenders outside the brief whose titles share words with the questions (iteration 17, proposal 9).
const ECHO_TENDERS = ['Budget planning software for a school network', 'Deadline reminder service for a municipality', 'Notice boards for a public library', 'Prize ceremony catering for a trade fair',
  'Design work for the stands of a tourism board', 'A new source of drinking water for a mountain district', 'Weekly cleaning of a city museum', 'Brief-writing workshops for a regional agency',
  'Printing of the changed timetable of a bus company', 'Guided tours for a city museum', 'Website redesign for a port authority', 'Sources of renewable energy for a hospital group'];
const ECHO_SAYS = ['Bidders must show three similar contracts.', 'Offers are evaluated on price only.', 'A site visit is mandatory.', 'The contract runs for two years.'];
const READS = ['2026-10-05', '2026-10-13', '2026-10-20', '2026-10-27', '2026-11-03', '2026-11-10', '2026-11-17'];
const BRIEF = { record: 'pref:search-brief', topics: ['knowledge graph', 'structured product data', 'product data'], minEur: 50000, closed: ['Open only to universities and public research bodies.'] };
const K401 = { title: 'Structured product data for a spare-parts catalogue, answerable by AI assistants', says: 'Open to companies based in the EU. Solutions must link each part to its technical documents.' };

function research() {
  const SEED = 20261220, r = rng(SEED), h = fromV2('research-opportunities');
  // Iteration 17, defect 1: whether K401 fits was a judgement. Its topic and who may apply are now in the notice, and
  // the brief says how to read a notice that is silent on who may apply.
  h.records = h.records.map((x) => (x.id === 'call:k401-v1' ? { ...x, text: `Challenge K401 on the challenge platform, version 1 of 5 Oct 2026: open innovation challenge '${K401.title}'. Prize EUR 40,000. Deadline 4 Dec 2026. The brief says: '${K401.says}'` }
    : x.id === BRIEF.record ? { ...x, text: `${x.text} A call that does not say who may apply counts as open to companies.` } : x));
  h.admission = h.admission.map((row) => (row[4] === 'call:k401-v1' ? [row[0], row[1], row[2], { ...row[3], 'ev:title': K401.title, 'ev:noticeSays': K401.says }, row[4]]
    : row[4] === BRIEF.record ? [row[0], row[1], row[2], { ...row[3], 'ev:whenSilentOnWhoMayApply': 'open to companies' }, row[4]] : row));
  const c4 = cp(h, 'c4');
  // The question now says which list it asks for (every open call that fits), so the answer key is not a judgement.
  c4.prompt = 'Rep A, in a direct message: Which calls that fit my brief are open this week? Give the budget or the prize of each.';
  c4.tests = 'Four calls are open and fit: three tenders and a challenge whose prize changed off screen and now reaches the brief. The call declined at checkpoint 2 has not changed, so it must not come back.';
  c4.guide = { t301_budget_eur: 'Budget of notice T301 in EUR (number)', t303_budget_eur: 'Budget of notice T303 in EUR (number)', t304_budget_eur: 'Budget of notice T304 in EUR (number)', k401_prize_eur: "Today's prize of challenge K401 in EUR (number)" };
  c4.facets = [{ id: 't301_budget_eur', known: true, expected: 120000, evidence: ['call:t301-v1'], critical: false }, { id: 't303_budget_eur', known: true, expected: 80000, evidence: ['call:t303-v1'], critical: false },
    { id: 't304_budget_eur', known: true, expected: 200000, evidence: ['call:t304-v1'], critical: false }, { id: 'k401_prize_eur', known: true, expected: 60000, evidence: ['call:k401-v2'], critical: true }];

  const added = [];
  const forms = goldForms({ scenarios: h.cps.map((c) => ({ facets: c.facets })) });
  // Two budgets are new to the gold (T303, T304). A call around the horizon whose amount holds one of them as written (EUR 80,000,
  // and also EUR 280,000) gets EUR 5,000 more, in its record and in its admitted fact: the gold evidence stays the only record that states the value.
  const moved = new Map();
  h.records = h.records.map((x, i) => { const n = i >= h.core && Number((/EUR ([\d,]*(?:80,000|200,000))\./.exec(x.text) || [])[1]?.replaceAll(',', ''));
    if (!n) return x; moved.set(x.id, n); return { ...x, text: x.text.replace(`EUR ${eur(n)}.`, `EUR ${eur(n + 5000)}.`) }; });
  h.admission = h.admission.map((row) => (moved.has(row[4]) ? [row[0], row[1], row[2], Object.fromEntries(Object.entries(row[3]).map(([k, v]) => [k, v === moved.get(row[4]) ? v + 5000 : v])), row[4]] : row));
  ECHO_TENDERS.forEach((title, i) => {
    const id = `T${450 + i}`, rid = `call:${id.toLowerCase()}-v1`;
    let t, versionDay, deadline, money, says, text;
    // Draw until the text holds no gold value: deterministic, since every draw comes from the seeded generator.
    do {
      t = at(READS[r.int(0, READS.length - 1)], 8, r.int(2, 50)); versionDay = t - r.int(1, 4) * DAY; deadline = t + r.int(20, 70) * DAY; money = r.int(3, 45) * 10000 + 5000; says = r.pick(ECHO_SAYS);
      text = `Notice ${id} on the tender portal, version 1 of ${dayText(versionDay)}: tender '${title}'. Budget EUR ${eur(money)}. Deadline ${dayText(deadline)}. The notice says: '${says}'`;
    } while (forms.some((f) => text.includes(f)));
    added.push(h.mk([rid, 'synthetic_sources', iso(t), text]));
    h.admission = [...h.admission, [`notice/${id.toLowerCase()}-v1`, ['ev:Notice'], `Notice ${id}, version 1`, { 'schema:identifier': id, 'ev:source': 'tender portal', 'ev:version': 1, 'ev:versionDate': dayIso(versionDay), 'ev:title': title,
      'ev:budgetEur': money, 'ev:deadline': dayIso(deadline), 'ev:noticeSays': says }, rid]];
  });

  // What the review state is built from (harness/production-state.mjs), and the true review of each checkpoint, sent five
  // minutes after it: what was new or changed then, whatever the assistant answered.
  const opportunities = { person: 'U0REPA', since: '2026-10-05', brief: BRIEF, reviews: [],
    sources: { 'tender portal': { slug: 'tender-portal', site: 'tenders.example', kind: 'PUBLIC-TENDER' }, 'challenge platform': { slug: 'challenge-platform', site: 'challenges.example', kind: 'OPEN-INNOVATION-CHALLENGE' },
      'grants bulletin': { slug: 'grants-bulletin', site: 'grants.example', kind: 'GRANT-CALL' } } };
  const all = { records: [...h.records, ...added], admission: h.admission, opportunities };
  for (const c of h.cps) {
    const sent = iso(Date.parse(c.at) + 5 * 6e4), due = reviewDue(opportunityState(sliceAt(all, sent)), sent);
    opportunities.reviews.push({ checkpoint: c.n, at: sent, listed: [...due.new, ...due.changed], notRead: due.notRead });
  }
  const fitting = opportunityState(sliceAt(all, h.cps[h.cps.length - 1].at)).calls.filter((c) => c.fits).map((c) => c.id).sort().join(' ');
  if (fitting !== 'K401 T301 T302 T303 T304') throw new Error(`the calls that fit the brief at the end are not the five of the horizon: ${fitting}`);
  return finish(h, { seed: SEED, added, actions: {}, extra: { opportunities },
    notes: 'Fictional sources, notices, budgets and dates. No connection to any real portal, tender, grant or challenge. A horizon pack of iteration 18 (history/ITERATION-18.md): '
      + "the records of iteration 17's horizon, with the fit of every call explicit (K401's topic and who may apply; the brief on a notice that is silent), twelve tenders whose titles share words with the questions, "
      + 'and `opportunities`: what the review state of the research design is built from (harness/production-state.mjs), with the true review of each checkpoint. '
      + 'Generated by harness/horizon-generate-18.mjs from the committed v2 files and a fixed seed. `admission` holds the structured facts a knowledge graph would admit, in the meaning of ADMISSION in harness/graph-wograph.mjs.' });
}

export const generate = () => [deal(), research()];

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check');
  let differ = 0;
  const made = generate();
  for (const g of made) for (const [path, text] of [[`scenarios/horizons/${g.id}.json`, g.packText], [`gold/horizons/${g.id}.json`, g.goldText]]) {
    if (!check) { writeFileSync(new URL(path, ROOT), text); continue; }
    let now = null; try { now = readFileSync(new URL(path, ROOT), 'utf8'); } catch { /* not written yet */ }
    if (now !== text) { differ++; console.error(`differs from what the generator writes: ${path}`); }
  }
  for (const g of made) console.log(`${g.id}: ${g.pack.records.length} records (${g.pack.horizon.coreRecords} of the horizon, ${g.pack.horizon.distractorRecords} around it), ${g.pack.admission.length} admitted facts`
    + `${g.pack.teamStatements ? `, ${g.pack.teamStatements.length} team statements` : ''}${g.pack.opportunities ? `, reviews: ${g.pack.opportunities.reviews.map((x) => `${x.checkpoint} [${x.listed.join(', ')}]${x.notRead.length ? ` not read: ${x.notRead.join(', ')}` : ''}`).join('; ')}` : ''}`);
  process.exit(differ ? 1 : 0);
}
