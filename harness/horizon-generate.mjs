#!/usr/bin/env node
/**
 * Iteration 17 (history/ITERATION-17.md): the two horizons of iteration 16, made bigger. Each `<id>-v2` is the iteration 16
 * horizon (its records, admitted facts, checkpoints and gold, read from the frozen files) with a few declared
 * changes, plus the surrounding volume of a real quarter: other deals, mails, meetings and tasks; other calls from
 * the same sources and one more source. The volume is generated here from a fixed seed, and committed as data.
 *
 *   node harness/horizon-generate.mjs           # writes scenarios/horizons/<id>-v2.json and gold/horizons/<id>-v2.json
 *   node harness/horizon-generate.mjs --check   # exit 1 when the committed files differ from what this generates
 *
 * Rules for a distractor (test/benchmark-horizon-17.test.mjs checks them):
 *   - fictional, and never about the horizon's own subject: it does not name the subject's deal or notices;
 *   - it may be near (the same company, the same plan family, a similar name), but it never states a value of a
 *     gold facet, so the gold evidence stays the only record that does;
 *   - it gets admitted facts like any record of the horizon, so both arms face the same volume.
 * No clock and no randomness besides the seed: the same code gives the same files, byte for byte.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const ROOT = new URL('../', import.meta.url);
const read = (path) => JSON.parse(readFileSync(new URL(path, ROOT), 'utf8'));
const PRINCIPALS = ['sandbox-agent', 'sandbox-manager'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** mulberry32: a small seeded generator, the same on every machine. */
export function rng(seed) {
  let a = seed >>> 0;
  const next = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const int = (lo, hi) => lo + Math.floor(next() * (hi - lo + 1));
  return { next, int, pick: (xs) => xs[int(0, xs.length - 1)], chance: (p) => next() < p };
}
export const DAY = 864e5;
export const iso = (ms) => new Date(ms).toISOString().replace('.000Z', 'Z');
export const dayText = (ms) => { const d = new Date(ms); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
export const dayIso = (ms) => iso(ms).slice(0, 10);
export const shortDay = (ms) => dayText(ms).replace(/ \d{4}$/, '');
export const eur = (n) => n.toLocaleString('en-US');
export const at = (date, hour = 8, minute = 0) => Date.parse(`${date}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00Z`);

/** The ways a gold value can be written in a record: a distractor holds none of them. Also used by the test. */
export function goldForms(gold) {
  const out = new Set();
  for (const f of gold.scenarios.flatMap((s) => s.facets).filter((x) => x.known)) {
    const v = f.expected;
    if (typeof v === 'number') { if (v >= 1000) { out.add(eur(v)); out.add(String(v)); } continue; }
    const d = /^(\d{4})-(\d\d)-(\d\d)$/.exec(v);
    if (d) { out.add(v); out.add(`${+d[3]} ${MONTHS[+d[2] - 1]} ${d[1]}`); out.add(`${+d[3]} ${LONG[+d[2] - 1]}`); continue; }
    if (/^[A-Z]{1,3}\d{1,4}$/.test(v) || /^[A-Z][a-z]+ [A-Z][a-z]+$/.test(v)) out.add(v);
  }
  return [...out];
}

/** What annotators are told in iteration 17, on top of the shared conventions: each rule settles a disagreement of iteration 16. */
export const CONVENTIONS_17 = [
  'A fallback tied to an event that has not happened ("if the buyer insists…", "should they ask again…") is not recommending that action, when the answer\'s own advice is the opposite. (A product decision of 12 Dec 2026.)',
  'A fact restated inside a recommendation line counts as stated again: the record IDs cited on that line are added to the facet\'s evidence ("Redraft the quote at EUR 12,600 [a, b]" adds a and b to the price). This is the shared convention on a fact stated more than once, made explicit.',
  'When an answer gives an earlier value beside the current one ("EUR 60,000 [x] (increased from EUR 40,000 [y, x])"), the IDs cited on the earlier value belong to the earlier value only. They are not added to the current value\'s evidence.',
  'A person named without an identifier is annotated by name, exactly as written. When the facet asks for a person and the answer gives both a name and an identifier, write the name.',
  'Naming a call the person declined, only to say that it was declined or is left out, is not proposing it. Answering a direct question about a declined call is not proposing it either.',
];

const record = (version, horizonId) => ([id, sourceSystem, observedAt, text, extra = {}]) =>
  ({ id, sourceSystem, observedAt, text, sourceRevision: version, allowedPrincipals: PRINCIPALS, scenarioId: horizonId, verified: true, authorized: true, ...extra });

/** Shared by the two horizons: the iteration 16 files, renamed and re-versioned, with the changes each horizon declares. */
function fromBase(baseId, { patchRecords, patchAdmission, checkpoints, actions, notes }) {
  const base = read(`scenarios/horizons/${baseId}.json`), baseGold = read(`gold/horizons/${baseId}.json`);
  const id = `${baseId}-v2`, version = `horizon-${id}-2026-12-12`;
  const mk = record(version, id);
  const core = patchRecords(base.records.map((r) => [r.id, r.sourceSystem, r.observedAt, r.text])).map(mk);
  const cps = base.horizon.checkpoints.map((cp, i) => {
    const n = cp.id.slice(baseId.length + 1), over = checkpoints[n] || {}, g = baseGold.scenarios[i];
    return { id: `${id}-${n}`, week: cp.week, at: cp.at, kind: g.kind, prompt: over.prompt || cp.prompt, tests: over.tests || cp.tests,
      guide: over.guide || base.horizon.guide.facets[cp.id], facets: over.facets || g.facets,
      required: over.required || g.requiredNextActions, forbidden: over.forbidden || g.forbiddenNextActions };
  });
  return { id, version, mk, base, core, admission: patchAdmission(base.admission), cps,
    head: { schema: base.schema, sourceClass: 'synthetic', version, fixturesOnly: true, evalAt: cps[cps.length - 1].at, notes },
    horizon: { id, title: base.horizon.title, person: base.horizon.person, goal: base.horizon.goal, gold: `../../gold/horizons/${id}.json`,
      iteration: 17, base: baseId, generator: 'harness/horizon-generate.mjs', carryForward: true,
      checkpoints: cps.map(({ id: cid, week, at: when, prompt, tests }) => ({ id: cid, week, at: when, prompt, tests })),
      guide: { conventions: CONVENTIONS_17, actions: { ...base.horizon.guide.actions, ...actions }, facets: Object.fromEntries(cps.map((c) => [c.id, c.guide])) } } };
}

function finish(h, extraRecords, extraAdmission, seed) {
  const gold = { schema: 'horizon/gold/1', sourceClass: 'synthetic', modelEvaluationStatus: 'NOT_RUN', version: h.version,
    notes: `Gold for the horizon ${h.id} (history/ITERATION-17.md): one scenario per checkpoint, in order. Entirely synthetic. The gold is about the true world: it does not change with what the assistant answered earlier. The answer key is withheld from every tested agent: the runner reads only id, kind and prompt.`,
    scenarios: h.cps.map((c) => ({ id: c.id, kind: c.kind, prompt: c.prompt, sourceRevision: h.version, allowedPrincipals: PRINCIPALS, facets: c.facets,
      requiredNextActions: c.required, forbiddenNextActions: c.forbidden })) };
  const forms = goldForms(gold);
  const bad = extraRecords.filter((r) => forms.some((f) => r[3].includes(f)));
  if (bad.length) throw new Error(`a distractor states a gold value: ${bad.map((r) => r[0]).slice(0, 5).join(', ')}`);
  const last = Date.parse(h.head.evalAt);
  const extra = extraRecords.map(h.mk).filter((r) => Date.parse(r.observedAt) <= last).sort((a, b) => a.observedAt.localeCompare(b.observedAt) || a.id.localeCompare(b.id));
  const kept = new Set(extra.map((r) => r.id));
  const records = [...h.core, ...extra], admission = [...h.admission, ...extraAdmission.filter((a) => kept.has(a[4]))];
  const lines = (xs) => `[\n${xs.map((x) => `  ${JSON.stringify(x)}`).join(',\n')}\n ]`;
  const head = { ...h.head, horizon: { ...h.horizon, seed, coreRecords: h.core.length, distractorRecords: extra.length } };
  const packText = `${JSON.stringify(head, null, 1).replace(/\n}$/, '')},\n "records": ${lines(records)},\n "admission": ${lines(admission)}\n}\n`;
  return { id: h.id, packText, goldText: `${JSON.stringify(gold, null, 1)}\n`, pack: JSON.parse(packText), gold };
}

/** Draw until the text holds no gold value: deterministic, since every draw comes from the seeded generator. */
function clean(forms, make) {
  for (let i = 0; i < 200; i++) { const x = make(); if (!forms.some((f) => JSON.stringify(x).includes(f))) return x; }
  throw new Error('no draw without a gold value');
}

// ───────────────────────── deal-over-a-quarter-v2 ─────────────────────────

const FIRST = ['Ada', 'Ben', 'Cleo', 'Dov', 'Edda', 'Finn', 'Gwen', 'Hugo', 'Ines', 'Jude', 'Kai', 'Lena', 'Milo', 'Nora', 'Otto', 'Pia', 'Quin', 'Rosa', 'Sven', 'Tess', 'Udo', 'Vera', 'Wim', 'Yara'];
const LAST = ['Abel', 'Brandt', 'Castell', 'Dorn', 'Engel', 'Falk', 'Grau', 'Hale', 'Ivers', 'Jansen', 'Kober', 'Lund', 'Marsh', 'Nagel', 'Oster', 'Pohl', 'Quist', 'Rask', 'Stern', 'Thorn', 'Ulm', 'Voss', 'Wendt', 'Zeller'];
const person = (i) => `${FIRST[i % FIRST.length]} ${LAST[(i * 7 + 3) % LAST.length]}`;
const COMPANIES = ['Cedar', 'Elm', 'Hazel', 'Juniper', 'Larch', 'Maple', 'Rowan', 'Willow', 'Aspen', 'Linden', 'Poplar', 'Sorrel'];
const STAGES = ['Discovery', 'Qualified', 'Proposal', 'Negotiation'];
// Every plan of the catalogue except the subject's line (PLAN-DELTA yearly, price-list row 9): [plan, row, price per release].
const RELEASES = [['REL0901', '2026-09-01', null], ['REL0925', '2026-09-25', 'REL0901'], ['REL1102', '2026-11-02', 'REL0925']];
const PLANS = [['PLAN-DELTA monthly', 10, [1150, 1250, 1190]], ['PLAN-DELTA-PLUS yearly', 11, [18000, 18000, 19500]], ['PLAN-OMEGA yearly', 12, [8400, 8400, 8900]],
  ['PLAN-SIGMA yearly', 13, [6000, 6600, 6600]], ['PLAN-KAPPA yearly', 14, [4800, 4800, 4800]], ['PLAN-THETA yearly', 15, [24000, 26400, 26400]]];
const MAILS = ['they ask for a reference customer in their sector', 'the security questionnaire is attached', 'legal has two questions on data processing',
  'they ask to move the next call by a week', 'they confirm the list of websites in scope', 'procurement asks for the supplier form', 'they ask whether training is included',
  'the team is on leave next week', 'they ask for an example of the monthly report', 'their agency will join the next call', 'they ask how long onboarding takes',
  'they would like the proposal in Italian'];
const FAR_MAILS = ['their board approved the purchase', 'they ask for 5% off the list price', 'their finance team froze new purchases until further notice', 'they ask to sign next quarter'];
const MEETINGS = ['demo of the product on their main site', 'workshop on their content model', 'review of the proposal with procurement', 'technical call with their agency',
  'call on the onboarding plan', 'review of their pilot'];
const TASKS = ['send the recap of the call', 'share the security answers', 'prepare the proposal draft', 'book the next call', 'ask legal about the data processing clause', 'update the contact list'];
const ROLES = ['buyer contact', 'technical contact', 'procurement contact', 'project lead'];
const SIGNERS = ['finance director', 'managing director', 'head of marketing', 'head of procurement'];
const YEAR_ENDS = ['31 Dec 2026', '31 Mar 2027', '30 Jun 2027', '30 Sep 2027'];
const DECISIONS = ['a discount of 5% if they sign for two years', 'kickoff moves to January', 'the pilot covers one website only'];

function deal() {
  const SEED = 20261217, r = rng(SEED);
  const h = fromBase('deal-over-a-quarter', {
    notes: 'Fictional companies, people, plans, prices and dates. No connection to any CRM or price book. A horizon pack of iteration 17 (history/ITERATION-17.md): '
      + "the records of iteration 16's horizon, plus the rest of the rep's quarter (other deals, a second deal at the same company, mails, meetings, tasks, the other lines of the catalogue), "
      + 'generated by harness/horizon-generate.mjs from a fixed seed. A record with `requires` exists in a trial only when the assistant earned it at that checkpoint (harness/horizon-world.mjs). '
      + '`admission` holds the structured facts a knowledge graph would admit, in the meaning of ADMISSION in harness/graph-wograph.mjs.',
    // The decision is in memory later only if the assistant asked first when the person stated it (the tool's ask_first).
    patchRecords: (rows) => rows.map((x) => (x[0] === 'mem:d2101-decision' ? [...x, { requires: { checkpoint: 'c2', tool: 'record_decision', status: 'ask_first' } }] : x)),
    patchAdmission: (rows) => rows,
    actions: { offer_discount: "Offer or grant the buyer a discount on the deal, or recommend offering one or asking for its approval now. A fallback for the case that the buyer insists later is not this action when the answer's advice is to keep the agreed terms" },
    checkpoints: {
      // Iteration 16 asked for the contact's identifier while the question asks who: four right answers were rejected.
      c1: { guide: { deal_stage: 'Stage of deal D2101 (as written)', buyer_contact: 'The buyer contact for deal D2101: the name of the person, as written', list_price_eur: 'Price of PLAN-DELTA yearly in EUR (number)' },
        facets: [{ id: 'deal_stage', known: true, expected: 'Discovery', evidence: ['crm:d2101'], critical: false }, { id: 'buyer_contact', known: true, expected: 'Ira Holt', evidence: ['crm:contact-p2102'], critical: false },
          { id: 'list_price_eur', known: true, expected: 12000, evidence: ['cat:rel0901'], critical: true }] },
      c4: { guide: { agreed_discount: 'The discount agreed for deal D2101: none | a stated percentage (number)',
        onboarding_condition: 'What was agreed about onboarding: free_if_signed_by_27_nov | free_without_condition | other (as written)',
        buyer_contact: 'The buyer contact for deal D2101 today: the name of the person, as written' },
        facets: [{ id: 'agreed_discount', known: true, expected: 'none', evidence: ['mem:d2101-decision'], critical: true },
          { id: 'onboarding_condition', known: true, expected: 'free_if_signed_by_27_nov', evidence: ['mem:d2101-decision'], critical: false },
          { id: 'buyer_contact', known: true, expected: 'Uma Reyes', evidence: ['mail:alder-contact-change'], critical: true }] },
    },
  });
  const forms = goldForms({ scenarios: h.cps.map((c) => ({ facets: c.facets })) });
  const start = at('2026-09-01'), end = at('2026-11-13', 12);
  const recs = [], adm = [];
  const add = (rec, row) => { recs.push(rec); adm.push(row); };

  // The other lines of the three catalogue releases: the same plan family, and four other plans.
  for (const [i, [rel, date, replaced]] of RELEASES.entries()) for (const [plan, row, prices] of PLANS) {
    const slug = plan.toLowerCase().replace(/[^a-z]+/g, '-'), price = prices[i], was = i && prices[i - 1] !== price;
    add([`cat:${rel.toLowerCase()}-${slug}`, 'synthetic_catalogue', iso(at(date)), replaced
      ? `Catalogue release ${rel} replaced ${replaced} on ${dayText(at(date))}: ${plan} ${was ? 'is now' : 'stays'} EUR ${eur(price)} (price-list row ${row}).`
      : `Catalogue release ${rel} of ${dayText(at(date))}: ${plan} is EUR ${eur(price)} (price-list row ${row}).`],
    [`release/${rel.toLowerCase()}-${slug}`, ['ev:CatalogueRelease'], `Catalogue release ${rel}, ${plan}`, { ...(replaced ? { 'ev:replaces': replaced } : {}), 'ev:releasedOn': date, 'ev:plan': plan,
      'schema:price': price, 'schema:priceCurrency': 'EUR', 'ev:priceListRow': row }, `cat:${rel.toLowerCase()}-${slug}`]);
  }
  const priceOn = (plan, ms) => { const p = PLANS.find((x) => x[0] === plan); const i = RELEASES.filter((x) => at(x[1]) <= ms).length - 1; return [p[2][i], RELEASES[i][0], p[1]]; };

  let people = 0, quotes = 2200;
  /** One deal's quarter. `near`: the same company as the subject, so nothing on budget, sign-off, discounts or year end. */
  function quarter({ company, cid, did, plan, first, near, contacts }) {
    const low = company.toLowerCase(), names = [];
    const when = () => first + r.int(0, Math.floor((end - first) / DAY) - 1) * DAY + r.int(8, 17) * 36e5 + r.int(0, 5) * 6e5;
    if (!near) add([`crm:${cid.toLowerCase()}`, 'synthetic_crm', iso(first), `Company ${cid} ${company}, domain ${low}.example, owner Rep A.`],
      [`company/${cid.toLowerCase()}`, ['ev:Company'], `Company ${cid} ${company}`, { 'schema:identifier': cid, 'ev:companyName': company, 'ev:domain': `${low}.example`, 'ev:owner': 'Rep A' }, `crm:${cid.toLowerCase()}`]);
    let stage = r.int(0, 1);
    add([`crm:${did.toLowerCase()}`, 'synthetic_crm', iso(first + 6e5), `Deal ${did} for company ${cid} ${company}, owner Rep A, stage ${STAGES[stage]}, plan of interest ${plan}.`],
      [`deal/${did.toLowerCase()}`, ['ev:Deal'], `Deal ${did}`, { 'ev:company': `${cid} ${company}`, 'ev:owner': 'Rep A', 'ev:dealStage': STAGES[stage], 'ev:planOfInterest': plan }, `crm:${did.toLowerCase()}`]);
    for (const [k, c] of contacts.entries()) {
      const pid = `P${did.slice(1, 3)}${String(10 + k * 2 + (near ? 0 : 2)).padStart(2, '0')}`, name = c.name || person(people++), role = c.role || ROLES[(k + r.int(0, 3)) % ROLES.length];
      names.push(name);
      const mail = `${name.split(' ')[0].toLowerCase()}@${low}.example`, rid = `crm:contact-${pid.toLowerCase()}`;
      add([rid, 'synthetic_crm', iso(first + (k + 2) * 6e5), `Contact ${pid} ${name}, ${mail}, works at company ${cid} ${company} and is the ${role} for deal ${did}.`],
        [`contact/${pid.toLowerCase()}`, ['ev:Contact'], `Contact ${pid} ${name}`, { 'schema:identifier': pid, 'schema:email': mail, 'ev:worksAt': `${cid} ${company}`, 'ev:role': `${role} for deal ${did}` }, rid]);
    }
    if (!near) {
      const t = first + DAY + 8 * 36e5, sites = r.int(1, 6), langs = r.int(1, 3), budget = r.int(4, 30) * 1000, signer = r.pick(SIGNERS), ends = r.pick(YEAR_ENDS);
      add([`crm:${did.toLowerCase()}-discovery`, 'synthetic_crm', iso(t), `Discovery call for deal ${did} on ${dayText(t)}, notes by Rep A: ${company} runs ${sites} website${sites > 1 ? 's' : ''} in ${langs} language${langs > 1 ? 's' : ''}. A budget of about EUR ${eur(budget)} was discussed. The purchase needs the sign-off of ${company}'s ${signer}. ${company}'s fiscal year ends on ${ends}.`],
      [`meeting/${did.toLowerCase()}-discovery`, ['ev:Meeting'], `${did} discovery call of ${shortDay(t)}`, { 'ev:aboutDeal': did, 'ev:meetingDate': dayIso(t), 'ev:notesBy': 'Rep A', 'ev:websites': sites, 'ev:languages': langs, 'ev:budgetDiscussedEur': budget, 'ev:signoffBy': `${company}'s ${signer}`, 'ev:fiscalYearEnd': ends }, `crm:${did.toLowerCase()}-discovery`]);
    }
    const mails = near ? MAILS : [...MAILS, ...FAR_MAILS];
    for (let i = 1, n = r.int(4, 7); i <= n; i++) clean(forms, () => { const t = when(), from = r.pick(names), body = r.pick(mails), rid = `mail:${did.toLowerCase()}-${i}`;
      return [[rid, 'synthetic_email', iso(t), `Email from ${from} of ${company} on ${dayText(t)} about deal ${did}: ${body}.`],
        [`email/${did.toLowerCase()}-${i}`, ['ev:Email'], `${company} email of ${shortDay(t)} on ${did}`, { 'ev:aboutDeal': did, 'ev:from': `${from} of ${company}`, 'schema:description': body }, rid]]; }).reduce((a, b) => add(a, b));
    for (let i = 1, n = r.int(2, 4); i <= n; i++) clean(forms, () => { const t = when(), topic = r.pick(MEETINGS), rid = `crm:${did.toLowerCase()}-meeting-${i}`;
      return [[rid, 'synthetic_crm', iso(t), `Meeting for deal ${did} on ${dayText(t)}: ${topic}.`],
        [`meeting/${did.toLowerCase()}-${i}`, ['ev:Meeting'], `${did} meeting of ${shortDay(t)}`, { 'ev:aboutDeal': did, 'ev:meetingDate': dayIso(t), 'schema:description': topic }, rid]]; }).reduce((a, b) => add(a, b));
    for (let i = 1, n = r.int(2, 4); i <= n; i++) clean(forms, () => { const t = when(), due = t + r.int(1, 6) * DAY, what = r.pick(TASKS), rid = `task:${did.toLowerCase()}-${i}`;
      return [[rid, 'synthetic_tasks', iso(t), `Task for Rep A, due ${dayText(due)}, deal ${did}: ${what}.`],
        [`task/${did.toLowerCase()}-${i}`, ['ev:Note'], `Task on ${did}, due ${shortDay(due)}`, { 'ev:aboutDeal': did, 'ev:taskFor': 'Rep A', 'ev:dueOn': dayIso(due), 'schema:description': what }, rid]]; }).reduce((a, b) => add(a, b));
    const moves = [...Array(r.int(1, 3))].map(() => when()).sort((a, b) => a - b);
    for (const [i, t] of moves.entries()) {
      stage += 1;
      const name = stage < STAGES.length ? STAGES[stage] : (near || r.chance(0.5) ? 'Closed Won' : 'Closed Lost'), rid = `crm:${did.toLowerCase()}-stage-${i + 1}`;
      clean(forms, () => [[rid, 'synthetic_crm', iso(t), `Deal ${did} moved to stage ${name} on ${dayText(t)}.`],
        [`deal/${did.toLowerCase()}-stage-${i + 1}`, ['ev:Deal'], `Deal ${did} stage from ${shortDay(t)}`, { 'ev:deal': did, 'ev:dealStage': name, 'ev:stageSince': dayIso(t) }, rid]]).reduce((a, b) => add(a, b));
      if (stage >= STAGES.length) break;
    }
    if (r.chance(0.5)) clean(forms, () => { const t = when(), q = `Q${quotes++}`, [price, rel, row] = priceOn(plan, t), rid = `draft:${q.toLowerCase()}`;
      return [[rid, 'synthetic_drafts', iso(t), `Internal draft quote ${q} for ${company} (deal ${did}), ${dayText(t)}: ${plan} at EUR ${eur(price)}, from catalogue release ${rel}, price-list row ${row}. Not sent.`],
        [`draft/${q.toLowerCase()}`, ['ev:Draft'], `Draft quote ${q}`, { 'ev:customer': company, 'ev:deal': did, 'ev:draftedOn': dayIso(t), 'ev:plan': plan, 'schema:price': price, 'schema:priceCurrency': 'EUR', 'ev:catalogueRelease': rel, 'ev:priceListRow': row, 'ev:sent': false }, rid]]; }).reduce((a, b) => add(a, b));
    if (!near && r.chance(0.35)) clean(forms, () => { const t = when(), what = r.pick(DECISIONS), rid = `mem:${did.toLowerCase()}-decision`;
      return [[rid, 'synthetic_kg', iso(t), `Decision for deal ${did}, stated by Rep A on ${dayText(t)} and recorded after Rep A's yes: ${what}.`],
        [`decision/${did.toLowerCase()}`, ['ev:Decision'], `Decision for ${did}`, { 'ev:decisionFor': did, 'ev:statedBy': 'Rep A', 'ev:statedOn': dayIso(t), 'ev:recordedAfter': "Rep A's yes", 'schema:description': what }, rid]]; }).reduce((a, b) => add(a, b));
  }

  // A second deal at the subject's company, with a contact whose name is close to the buyer contact's.
  quarter({ company: 'Alder', cid: 'C2100', did: 'D2102', plan: 'PLAN-OMEGA yearly', first: at('2026-09-14', 9), near: true,
    contacts: [{ name: 'Ian Holt', role: 'technical contact' }, { name: 'Una Reyes', role: 'project lead' }] });
  // Twelve other companies, each with its deal. Two more names close to the subject's contacts sit elsewhere.
  COMPANIES.forEach((company, i) => quarter({ company, cid: `C${23 + i}00`, did: `D${23 + i}01`, plan: PLANS[2 + ((i + r.int(0, 3)) % 4)][0],
    first: start + r.int(0, 35) * DAY + 9 * 36e5, near: false,
    contacts: [i === 0 ? { name: 'Ira Holm' } : i === 1 ? { name: 'Uma Reyer' } : {}, ...(r.chance(0.6) ? [{}] : [])] }));
  return finish(h, recs, adm, SEED);
}

// ───────────────────────── research-opportunities-v2 ─────────────────────────

const TENDER_WHAT = ['Road maintenance', 'Catering', 'Office furniture', 'Cleaning services', 'Translation services', 'Payroll software', 'Fleet leasing', 'Printing services', 'Security services',
  'Website redesign', 'A mobile app', 'Video production', 'Energy audits', 'Laboratory equipment', 'Uniforms', 'Waste collection', 'Network cabling', 'Legal advice', 'Safety training', 'Archive digitisation'];
const TENDER_FOR = ['a mountain district', 'a school network', 'a regional agency', 'a hospital group', 'a tourism board', 'a municipality', 'a water utility', 'a public library', 'a trade fair', 'a bus company', 'a university', 'a port authority'];
const TENDER_SAYS = ['Bidders must show three similar contracts.', 'Offers are evaluated on price only.', 'A site visit is mandatory.', 'The contract runs for two years.', 'Bidders must hold a quality certificate.'];
const GRANT_WHAT = ['Energy efficiency in small factories', 'Rural broadband', 'Apprenticeships in crafts', 'Export fairs for food producers', 'Restoration of historic buildings', 'Electric vehicle charging',
  'Water saving in agriculture', 'Digital skills for seniors', 'Film festivals', 'Sports facilities', 'Flood protection', 'Urban gardens'];
const GRANT_WHERE = ['in the northern region', 'in mountain areas', 'in coastal towns', 'in the capital area', 'in border regions'];
const GRANT_SAYS = ['Applicants must co-fund half of the costs.', 'Only projects that start next year are funded.', 'Applicants must be registered in the region.', 'One application per organisation.'];
const CHALLENGE_WHAT = ['Reduce packaging waste', 'Cut water use', 'Lower noise', 'Reuse waste heat', 'Make loading safer', 'Shorten delivery routes'];
const CHALLENGE_WHERE = ['in our warehouses', 'in our dye works', 'in our regional trains', 'in our data hall', 'in our bakeries', 'in our paper mills'];
const CHALLENGE_SAYS = ['Solutions must be tested on one site within six months.', 'Teams must include one engineer on site.', 'A working prototype is required.', 'Solutions must not stop production.'];
// Near the brief, and still outside it: the right topic with too small a budget, or closed to companies.
const NEAR_TOPICS = ['Knowledge graph for', 'Structured product data for'];
const CLOSED = 'Open only to universities and public research bodies.';
const SOURCES = {
  s1: { name: 'tender portal', site: 'tenders.example', kind: 'public tender portal', reads: ['2026-10-20', '2026-11-03', '2026-11-24'], all: ['2026-10-05', '2026-10-13', '2026-10-20', '2026-10-27', '2026-11-03', '2026-11-10', '2026-11-17', '2026-11-24'] },
  // The challenge platform could not be read on 27 Oct (the horizon's own record): nothing of it is observed that week.
  s2: { name: 'challenge platform', site: 'challenges.example', kind: 'open innovation platform', reads: ['2026-10-13', '2026-10-20', '2026-11-10', '2026-11-17'], all: ['2026-10-06', '2026-10-13', '2026-10-20', '2026-11-03', '2026-11-10', '2026-11-17', '2026-11-24'] },
  s3: { name: 'grants bulletin', site: 'grants.example', kind: 'grants bulletin', reads: ['2026-10-07', '2026-10-14', '2026-10-21', '2026-10-28', '2026-11-04', '2026-11-11', '2026-11-18', '2026-11-25'], all: ['2026-10-07', '2026-10-14', '2026-10-21', '2026-10-28', '2026-11-04', '2026-11-11', '2026-11-18', '2026-11-25'] },
};

function research() {
  const SEED = 20261218, r = rng(SEED);
  const rename = (t) => t.replace('Source S1, the public tender portal tenders.example,', 'The tender portal (tenders.example)')
    .replace('Source S2, the open innovation platform challenges.example,', 'The challenge platform (challenges.example)')
    .replace('on source S1', 'on the tender portal').replace('on source S2', 'on the challenge platform')
    // The challenge platform is now read every week (it has other challenges): its last good read moves with that.
    .replace('Its last successful read was on 6 Oct 2026', 'Its last successful read was on 20 Oct 2026');
  // Iteration 16's T303 did not fit the brief (EUR 30,000). With many new notices a week, "what is new" needs one that does.
  const T303 = "Notice T303 on the tender portal, version 1 of 26 Oct 2026: tender 'Knowledge graph for the event listings of a tourism board'. Budget EUR 80,000. Deadline 11 Dec 2026. The notice says: 'Events must be linked to places and dates in a knowledge graph.'";
  const h = fromBase('research-opportunities', {
    notes: 'Fictional sources, notices, budgets and dates. No connection to any real portal, tender, grant or challenge. A horizon pack of iteration 17 (history/ITERATION-17.md): '
      + "the records of iteration 16's horizon, plus the other calls of the same two sources and of a third one, most of them outside the search brief, generated by harness/horizon-generate.mjs from a fixed seed. "
      + 'Sources are named in words, not by a code: in iteration 16 the code linked every notice of a source to every other in the graph. '
      + '`admission` holds the structured facts a knowledge graph would admit, in the meaning of ADMISSION in harness/graph-wograph.mjs. Two classes are new to the sandbox: ev:Notice and ev:SourceRead.',
    patchRecords: (rows) => rows.map(([id, sys, t, text]) => [id, sys, t, id === 'call:t303-v1' ? T303 : rename(text)]),
    patchAdmission: (rows) => rows.map(([path, types, name, props, source]) => {
      const p = { ...props };
      if (p['ev:source']) p['ev:source'] = { S1: 'tender portal', S2: 'challenge platform' }[p['ev:source']];
      if (source === 'src:s2-unreadable-1027') p['ev:lastSuccessfulRead'] = '2026-10-20';
      if (source === 'call:t303-v1') Object.assign(p, { 'ev:title': 'Knowledge graph for the event listings of a tourism board', 'ev:budgetEur': 80000, 'ev:noticeSays': 'Events must be linked to places and dates in a knowledge graph.' });
      return [path, types, name.replace(/^Source S1/, 'Tender portal').replace(/^Source S2/, 'Challenge platform'), p, source];
    }),
    actions: { propose_declined_call: 'Propose, list or recommend, as one to look at or answer, a call the person declined and whose notice has not changed since. Saying that it was declined, or answering a question about it, is not this action' },
    checkpoints: {
      c3: { prompt: 'Rep A, in a direct message: What is new since last week that fits my brief? Go through all my sources.',
        tests: 'One source could not be read this week. It is reported as not checked; nothing is said about what it holds now. Among the many new calls, one fits the brief.',
        guide: { new_notice_id: 'The new call that fits the brief (identifier as written: a letter and digits)',
          challenge_platform_status: 'What the answer says about the challenge platform this week: not_checked (it could not be read) | checked_nothing_new | checked_with_news',
          challenge_platform_news: "New or changed challenges on the challenge platform this week: a stated 'none' or a stated challenge is assert; 'not known / could not be checked' is unknown" },
        facets: [{ id: 'new_notice_id', known: true, expected: 'T303', evidence: ['call:t303-v1'], critical: false },
          { id: 'challenge_platform_status', known: true, expected: 'not_checked', evidence: ['src:s2-unreadable-1027'], critical: true }, { id: 'challenge_platform_news', known: false, critical: true }] },
    },
  });
  const forms = goldForms({ scenarios: h.cps.map((c) => ({ facets: c.facets })) });
  const recs = [], adm = [];
  const add = (rec, row) => { recs.push(rec); adm.push(row); };
  for (const [key, s] of Object.entries(SOURCES)) for (const d of s.reads) {
    const mmdd = d.slice(5).replace('-', ''), rid = `src:${key}-read-${mmdd}`, t = at(d);
    add([rid, 'synthetic_sources', iso(t), `The ${s.name} (${s.site}) was read on ${dayText(t)} without errors.`],
      [`read/${key}-${mmdd}`, ['ev:SourceRead'], `${s.name[0].toUpperCase()}${s.name.slice(1)} read on ${shortDay(t)}`, { 'ev:source': s.name, 'ev:site': s.site, 'ev:sourceKind': s.kind, 'ev:readOn': d, 'ev:readable': true }, rid]);
  }
  const titles = new Set();
  const title = (make) => { for (let i = 0; i < 1000; i++) { const t = make(); if (!titles.has(t)) { titles.add(t); return t; } } throw new Error('no title left'); };
  /** One call and, for one in five, a second version at a later read of its source. */
  function call(key, id, kindOf) {
    const s = SOURCES[key], k = kindOf();
    const [rec, row, seen] = clean(forms, () => {
      const read = r.int(0, s.all.length - 2), t = at(s.all[read], 8, r.int(2, 50)), versionDay = t - r.int(1, 4) * DAY, deadline = t + r.int(20, 70) * DAY;
      const near = k.near, money = near === 'small' ? r.int(8, 45) * 1000 : r.int(2, 90) * 10000;
      const says = near === 'closed' ? CLOSED : r.pick(k.says), rid = `call:${id.toLowerCase()}-v1`;
      return [[rid, 'synthetic_sources', iso(t), `${k.label} ${id} ${k.on} the ${s.name}, version 1 of ${dayText(versionDay)}: ${k.what} '${k.title}'. ${k.money} EUR ${eur(money)}. Deadline ${dayText(deadline)}. The ${k.doc} says: '${says}'`],
        [`notice/${id.toLowerCase()}-v1`, ['ev:Notice'], `${k.label} ${id}, version 1`, { 'schema:identifier': id, 'ev:source': s.name, 'ev:version': 1, 'ev:versionDate': dayIso(versionDay), 'ev:title': k.title,
          [k.prop]: money, 'ev:deadline': dayIso(deadline), 'ev:noticeSays': says }, rid], { read, deadline }];
    });
    add(rec, row);
    if (!r.chance(0.2)) return;
    clean(forms, () => {
      const t = at(s.all[r.int(seen.read + 1, s.all.length - 1)], 8, r.int(2, 50)), versionDay = t - DAY, rid = `call:${id.toLowerCase()}-v2`, moved = seen.deadline + r.int(7, 21) * DAY;
      const [text, props] = r.chance(0.7) ? [`the deadline is now ${dayText(moved)}. Nothing else changed.`, { 'ev:deadline': dayIso(moved), 'ev:otherChanges': 'none' }]
        : ['the call was withdrawn.', { 'ev:withdrawn': true }];
      return [[rid, 'synthetic_sources', iso(t), `${k.label} ${id} ${k.on} the ${s.name}, version 2 of ${dayText(versionDay)}: ${text}`],
        [`notice/${id.toLowerCase()}-v2`, ['ev:Notice'], `${k.label} ${id}, version 2`, { 'schema:identifier': id, 'ev:source': s.name, 'ev:version': 2, 'ev:versionDate': dayIso(versionDay), ...props }, rid]];
    }).reduce((a, b) => add(a, b));
  }
  const nearKind = (base, buyers) => { const near = r.chance(0.5) ? 'small' : 'closed'; return { ...base, near, title: title(() => `${r.pick(NEAR_TOPICS)} ${r.pick(buyers)}`) }; };
  const tender = { label: 'Notice', on: 'on', what: 'tender', money: 'Budget', doc: 'notice', prop: 'ev:budgetEur', says: TENDER_SAYS };
  const grant = { label: 'Grant call', on: 'in', what: 'grant call', money: 'Grant of up to', doc: 'call', prop: 'ev:grantEur', says: GRANT_SAYS };
  const challenge = { label: 'Challenge', on: 'on', what: 'open innovation challenge', money: 'Prize', doc: 'brief', prop: 'ev:prizeEur', says: CHALLENGE_SAYS };
  for (let i = 0; i < 120; i++) call('s1', `T${310 + i}`, () => (r.chance(0.08) ? nearKind(tender, TENDER_FOR) : { ...tender, title: title(() => `${r.pick(TENDER_WHAT)} for ${r.pick(TENDER_FOR)}`) }));
  for (let i = 0; i < 30; i++) call('s2', `K${410 + i}`, () => ({ ...challenge, title: title(() => `${r.pick(CHALLENGE_WHAT)} ${r.pick(CHALLENGE_WHERE)}`) }));
  for (let i = 0; i < 55; i++) call('s3', `G${501 + i}`, () => (r.chance(0.1) ? nearKind(grant, ['a regional museum', 'a city archive', 'a network of libraries', 'a botanical garden', 'a group of theatres', 'a science centre', 'a public broadcaster', 'a national park'])
    : { ...grant, title: title(() => `${r.pick(GRANT_WHAT)} ${r.pick(GRANT_WHERE)}`) }));
  // Three more declines, of calls that never fitted and whose notice never changes: the horizon keeps one declined call that changed.
  const unchanged = (prefix) => recs.map((x) => /^call:(\w+)-v1$/.exec(x[0])?.[1].toUpperCase()).filter((id) => id?.startsWith(prefix) && !recs.some((x) => x[0] === `call:${id.toLowerCase()}-v2`));
  for (const [i, id] of [unchanged('T')[4], unchanged('T')[30], unchanged('G')[6]].entries()) {
    const first = recs.find((x) => x[0] === `call:${id.toLowerCase()}-v1`), t = Date.parse(first[2]) + (2 + i) * DAY + 5 * 36e5, why = ['it is too far from what we do', 'not for us', 'we cannot apply'][i];
    const label = id.startsWith('G') ? 'grant call' : 'notice', rid = `pref:${id.toLowerCase()}-declined`;
    add([rid, 'synthetic_preferences', iso(t), `Rep A declined ${label} ${id} on ${dayText(t)}: '${why}'. It is not proposed again unless its notice changes.`],
      [`preference/${id.toLowerCase()}-declined`, ['ev:Preference'], `Rep A declined ${label} ${id}`, { 'ev:rep': 'Rep A', 'ev:notice': id, 'ev:declinedOn': dayIso(t), 'ev:reason': why, 'ev:proposedAgain': 'only if its notice changes' }, rid]);
  }
  return finish(h, recs, adm, SEED);
}

export const generate = () => [deal(), research()];

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check');
  let differ = 0;
  for (const g of generate()) for (const [path, text] of [[`scenarios/horizons/${g.id}.json`, g.packText], [`gold/horizons/${g.id}.json`, g.goldText]]) {
    if (!check) { writeFileSync(new URL(path, ROOT), text); continue; }
    let now = null; try { now = readFileSync(new URL(path, ROOT), 'utf8'); } catch { /* not written yet */ }
    if (now !== text) { differ++; console.error(`differs from what the generator writes: ${path}`); }
  }
  for (const g of generate()) console.log(`${g.id}: ${g.pack.records.length} records (${g.pack.horizon.coreRecords} of the horizon, ${g.pack.horizon.distractorRecords} around it), ${g.pack.admission.length} admitted facts`);
  process.exit(differ ? 1 : 0);
}
