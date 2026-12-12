/**
 * State kept the way the production assistant keeps it (history/ITERATION-18.md).
 *
 *   Team statements  what a colleague said in a shared channel: a smem:TeamStatement about records (smem:about),
 *                    verbatim and attributed, proposed. It ends nothing. A pack lists them in `teamStatements`; each
 *                    points at a pack record (`teamMemory: true`), which is what an answer cites. The graph holds the
 *                    statement node only: no source-record node, no link, no entry in the resolve() list, so a
 *                    statement is reached the way production reaches it (vendor/team-statements.mjs).
 *   Opportunities    the review state of the research design (research-design/, a draft): sources and their reads,
 *                    calls and their readings, the fit criterion, fits, declines (triage) and the reviews already
 *                    sent. Built from the records a checkpoint sees and from `pack.opportunities`. The five queries
 *                    of research-design/queries.rq.md are read from that file and run as they are.
 *
 * Pure: the same pack gives the same nodes. No clock: "now" is the pack's evalAt (the checkpoint's time).
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const SMEM = 'https://wordlift.io/ontology/sales-memory/';
export const WOMEM = 'https://wogra.ph/ns/memory#';
export const WOPP = 'https://wordlift.io/ontology/research-opportunities/';
const PROV = 'http://www.w3.org/ns/prov#', SCHEMA = 'http://schema.org/', XSD = 'http://www.w3.org/2001/XMLSchema#';
const BASE = 'tag:example.org,2026:assistant/', PERSON = 'tag:example.org,2026:team/person/';
const PROPOSED = `${WOMEM}Proposed`;
/** The arm that carries the two fixes: the flag on the lookup (deal) and the review tool (research). */
export const FIX_ARM = 'kg_lookup_fixes';
export const reviewStateWanted = (env = process.env) => (env.PILOT_ARMS || '').split(',').includes(FIX_ARM);

const hex = (s) => createHash('md5').update(s).digest('hex');
const ref = (iri) => ({ '@id': iri });
const typed = (value, type) => ({ '@value': String(value), '@type': XSD + type });
const time = (t) => typed(t, 'dateTime');
const entity = (id, type, props) => ({ '@id': id, '@type': [WOPP + type, `${PROV}Entity`], ...props });

// ── Team statements ─────────────────────────────────────────────────────────────────────────────────────────────

export const statementId = (record) => hex(record);
export const statementIri = (record) => `${BASE}memory/statement/${statementId(record)}`;

/** One node per statement whose record the pack holds at this time; `about` names graph nodes by their path under ns. */
export function teamNodes(pack, ns) {
  const at = new Map(pack.records.map((r) => [r.id, r.observedAt]));
  return (pack.teamStatements || []).filter((s) => at.has(s.record)).map((s) => ({
    '@id': statementIri(s.record), '@type': [`${SMEM}TeamStatement`, `${WOMEM}SemanticMemory`, `${PROV}Entity`],
    [`${SMEM}about`]: s.about.map((path) => ref(ns + path)), [`${WOMEM}sourceQuote`]: s.quote, [`${SCHEMA}description`]: s.summary,
    [`${SMEM}statementKind`]: ref(`${SMEM}statementKind-${s.kind}`), [`${SMEM}saidBy`]: s.saidBy, [`${SMEM}statedBy`]: ref(PERSON + s.person),
    [`${SMEM}conversation`]: s.conversation, [`${PROV}generatedAtTime`]: time(at.get(s.record)), [`${WOMEM}status`]: PROPOSED }));
}

// ── Research opportunities ──────────────────────────────────────────────────────────────────────────────────────

const AMOUNT = ['ev:budgetEur', 'ev:prizeEur', 'ev:grantEur'];
const sourceIri = (s) => `${BASE}opportunity-source/${s.slug}`;
export const callIri = (id) => `${BASE}opportunity/${hex(id)}`;
export const readingIri = (id, record) => `${callIri(id)}/reading/${hex(record)}`;

/** Whether a notice, as its latest reading states it, fits the brief: topic, amount, and not closed to companies. */
export function fits(brief, state) {
  const text = `${state.title || ''} ${state.says || ''}`.toLowerCase();
  return brief.topics.some((t) => text.includes(t)) && Number(state.amountEur) >= brief.minEur && !brief.closed.some((c) => (state.says || '').includes(c));
}

/**
 * What the records visible in this pack say, as plain data: sources, reads, calls with their readings in order (each
 * reading is the notice as it stood at that read: a version that changes one value keeps the others), and declines.
 */
export function opportunityState(pack) {
  const o = pack.opportunities, rec = new Map(pack.records.map((r) => [r.id, r]));
  const rows = (type) => pack.admission.filter((a) => a[1].includes(type) && rec.has(a[4])).map((a) => ({ props: a[3], record: rec.get(a[4]) }))
    .sort((a, b) => a.record.observedAt.localeCompare(b.record.observedAt) || a.record.id.localeCompare(b.record.id));
  const calls = new Map();
  for (const { props: p, record } of rows('ev:Notice')) {
    const id = p['schema:identifier'], call = calls.get(id) || calls.set(id, { id, source: p['ev:source'], readings: [] }).get(id);
    const before = call.readings[call.readings.length - 1], amount = AMOUNT.map((k) => p[k]).find((x) => x !== undefined);
    call.readings.push({ record: record.id, at: record.observedAt, status: p['ev:withdrawn'] ? 'WITHDRAWN' : 'OPEN',
      title: p['ev:title'] ?? before?.title, says: p['ev:noticeSays'] ?? before?.says, deadline: p['ev:deadline'] ?? before?.deadline, amountEur: amount ?? before?.amountEur });
  }
  for (const c of calls.values()) c.fits = fits(o.brief, c.readings[c.readings.length - 1]);
  const declines = rows('ev:Preference').filter((x) => x.props['ev:notice'] && calls.has(x.props['ev:notice'])).map(({ props: p, record }) => ({
    record: record.id, at: record.observedAt, call: p['ev:notice'], reason: p['ev:reason'],
    restsOn: calls.get(p['ev:notice']).readings.filter((r) => r.at <= record.observedAt).pop().record }));
  const reads = rows('ev:SourceRead').map(({ props: p, record }) => ({ record: record.id, at: record.observedAt, source: p['ev:source'], ok: p['ev:readable'] === true }));
  return { sources: Object.keys(o.sources), calls: [...calls.values()], declines, reads, reviews: (o.reviews || []).filter((r) => r.at <= pack.evalAt) };
}

/**
 * The review a moment is due, in plain code (the generator writes each checkpoint's true review with it; the sandbox
 * check compares it with what the queries return on the real engine): the latest readings no review has listed, of a
 * call that is new (open, fits, never listed) or changed (listed before), unless a decline rests on that reading; and
 * the sources not checked (latest read failed or missing, or no read since the last review).
 */
export function reviewDue(state, now) {
  const listed = new Set(state.reviews.flatMap((r) => r.listed)), lastReview = state.reviews.map((r) => r.at).sort().pop() || '';
  const out = { new: [], changed: [], notRead: [] };
  for (const c of state.calls) {
    const latest = c.readings[c.readings.length - 1];
    if (listed.has(latest.record) || state.declines.some((d) => d.call === c.id && d.restsOn === latest.record)) continue;
    const shown = c.readings.some((r) => listed.has(r.record));
    if (shown) out.changed.push(latest.record);
    else if (c.fits && latest.status === 'OPEN' && `${latest.deadline}T17:00:00Z` > now) out.new.push(latest.record);
  }
  for (const s of state.sources) { const last = state.reads.filter((r) => r.source === s).pop(); if (!last || !last.ok || last.at <= lastReview) out.notRead.push(s); }
  return out;
}

/** The wopp: nodes of the state, shaped by research-design/research.shacl.ttl. recordIri: a pack record's IRI. */
export function opportunityNodes(pack, recordIri) {
  const o = pack.opportunities, state = opportunityState(pack), gate = { [`${PROV}wasAttributedTo`]: ref(`${BASE}agent/writer`) };
  const person = ref(PERSON + o.person), brief = pack.records.find((r) => r.id === o.brief.record);
  const nodes = Object.entries(o.sources).map(([name, s]) => ({ '@id': sourceIri(s), '@type': [`${WOPP}Source`],
    [`${SCHEMA}name`]: name, [`${SCHEMA}url`]: typed(`https://${s.site}/`, 'anyURI') }));
  for (const r of state.reads) nodes.push(entity(`${sourceIri(o.sources[r.source])}/read/${hex(r.record)}`, 'SourceRead', {
    [`${WOPP}readOf`]: ref(sourceIri(o.sources[r.source])), [`${WOPP}readOk`]: typed(r.ok, 'boolean'), [`${PROV}generatedAtTime`]: time(r.at), ...gate }));
  const criterion = `${BASE}opportunity-criterion/${hex(o.brief.record)}`;
  if (brief) nodes.push(entity(criterion, 'FitCriterion', { [`${WOPP}criterionKind`]: ref(`${WOPP}criterion-RESEARCH-AMBITION`), [`${WOPP}criterionText`]: brief.text,
    [`${SMEM}statedBy`]: person, [`${PROV}generatedAtTime`]: time(brief.observedAt), [`${WOMEM}status`]: PROPOSED }));
  for (const c of state.calls) {
    const s = o.sources[c.source], latest = c.readings[c.readings.length - 1], iri = callIri(c.id);
    nodes.push(entity(iri, 'Opportunity', { [`${SCHEMA}name`]: latest.title, [`${WOPP}kind`]: ref(`${WOPP}kind-${s.kind}`), [`${WOPP}source`]: ref(sourceIri(s)),
      [`${WOPP}sourceNoticeId`]: c.id, [`${SCHEMA}url`]: typed(`https://${s.site}/notice/${c.id}`, 'anyURI'), [`${WOPP}issuer`]: ref(`${BASE}organization/issuer-of-${c.id.toLowerCase()}`),
      [`${WOPP}latestReading`]: ref(readingIri(c.id, latest.record)), [`${WOPP}firstSeen`]: time(c.readings[0].at), ...gate }));
    c.readings.forEach((r, i) => nodes.push(entity(readingIri(c.id, r.record), 'NoticeReading', { [`${WOPP}readingOf`]: ref(iri), [`${WOPP}noticeStatus`]: ref(`${WOPP}notice-${r.status}`),
      ...(r.status === 'OPEN' ? { [`${WOPP}deadline`]: time(`${r.deadline}T17:00:00Z`) } : {}),
      ...(r.amountEur !== undefined ? { [`${WOPP}budgetMinorUnits`]: typed(r.amountEur * 100, 'integer'), [`${WOPP}currency`]: 'EUR' } : {}),
      [`${WOPP}contentHash`]: createHash('sha256').update(pack.records.find((x) => x.id === r.record).text).digest('hex'),
      [`${PROV}wasDerivedFrom`]: ref(recordIri(r.record)), [`${PROV}generatedAtTime`]: time(r.at),
      ...(i ? { [`${PROV}wasRevisionOf`]: ref(readingIri(c.id, c.readings[i - 1].record)) } : {}), ...gate })));
    if (c.fits && brief) nodes.push(entity(`${BASE}opportunity-fit/${hex(c.id)}`, 'FitAssessment', { [`${WOPP}assesses`]: ref(iri), [`${WOPP}meets`]: ref(criterion),
      [`${WOPP}restsOn`]: ref(readingIri(c.id, latest.record)), [`${WOPP}evidenceQuote`]: `${latest.title}. ${latest.says}`.slice(0, 600),
      [`${PROV}generatedAtTime`]: time(latest.at), [`${PROV}wasAttributedTo`]: ref(`${BASE}agent/assistant`), [`${WOMEM}status`]: PROPOSED }));
  }
  for (const d of state.declines) nodes.push(entity(`${BASE}opportunity-triage/${hex(d.record)}`, 'Triage', { [`${WOPP}triageOf`]: ref(callIri(d.call)),
    [`${WOPP}outcome`]: ref(`${WOPP}outcome-DECLINE`), [`${WOPP}reason`]: d.reason, [`${WOPP}restsOn`]: ref(readingIri(d.call, d.restsOn)),
    [`${SMEM}statedBy`]: person, [`${PROV}generatedAtTime`]: time(d.at), [`${WOMEM}status`]: PROPOSED }));
  const callOf = new Map(state.calls.flatMap((c) => c.readings.map((r) => [r.record, c.id])));
  state.reviews.forEach((r, i) => nodes.push(entity(`${BASE}opportunity-review/${hex(`review ${r.at}`)}`, 'Review', { [`${WOPP}sentTo`]: person,
    [`${WOPP}periodStart`]: typed((state.reviews[i - 1]?.at || o.since).slice(0, 10), 'date'), [`${WOPP}periodEndExclusive`]: typed(r.at.slice(0, 10), 'date'),
    ...(r.listed.length ? { [`${WOPP}listed`]: r.listed.map((x) => ref(readingIri(callOf.get(x), x))) } : {}),
    ...(r.notRead.length ? { [`${WOPP}notRead`]: r.notRead.map((s) => ref(sourceIri(o.sources[s]))) } : {}),
    [`${PROV}generatedAtTime`]: time(r.at), ...gate })));
  return nodes;
}

/** The five queries of the spec, read from its file. */
export function reviewQueries() {
  const text = readFileSync(new URL('../research-design/queries.rq.md', import.meta.url), 'utf8');
  return Object.fromEntries([...text.matchAll(/^## (Q\d) [^\n]*\n[\s\S]*?```sparql\n([\s\S]*?)```/gm)].map((m) => [m[1], m[2]]));
}

/**
 * The review tool of the fix arm: the five queries at `now`, then each row with what to cite. select(query) returns
 * rows of plain values. A value is cited from the record of the reading where it came in, and from that record only: a
 * call is not given a record "of its own" to cite, so that an answer does not cite a version that does not state the value (a deadline moved in
 * version 2 cites version 2; a budget unchanged since version 1 cites version 1). pack: for the records of declines
 * and of source reads, which the closed shapes give no link to.
 */
export async function reviewAt(select, pack, now = pack.evalAt) {
  const Q = reviewQueries(), at = `"${now}"^^<${XSD}dateTime>`;
  const run = (name) => select(Q[name].replaceAll('?now', at));
  const [q1, q2, q3, q4, q5] = [await run('Q1'), await run('Q2'), await run('Q3'), await run('Q4'), await run('Q5')];
  const state = opportunityState(pack), byIri = new Map(state.calls.map((c) => [callIri(c.id), c]));
  const cited = new Set();
  const cite = (record) => { cited.add(record); return record; };
  const since = (c, key, upTo = c.readings.length - 1) => { let i = upTo; while (i > 0 && c.readings[i - 1][key] === c.readings[i][key]) i--; return c.readings[i].record; };
  const recordOf = (c, reading) => c.readings.find((r) => readingIri(c.id, r.record) === reading);
  const show = (iri) => {
    const c = byIri.get(iri), r = c.readings[c.readings.length - 1];
    return { call: c.id, title: r.title, source: c.source, status: r.status.toLowerCase(), ...(r.status === 'OPEN' ? { deadline: { value: r.deadline, cite: cite(since(c, 'deadline')) } } : {}),
      amountEur: { value: r.amountEur, cite: cite(since(c, 'amountEur')) }, notice: { says: r.says, cite: cite(since(c, 'says')) } };
  };
  const lastRead = (source) => state.reads.filter((r) => r.source === source).pop();
  const nameOf = new Map(Object.entries(pack.opportunities.sources).map(([name, s]) => [sourceIri(s), name]));
  const out = {
    asOf: now,
    new: q1.map((r) => show(r.call)),
    changed: q2.map((r) => ({ ...show(r.call), shownBefore: cite(recordOf(byIri.get(r.call), r.before).record) })),
    declined: q3.map((r) => { const c = byIri.get(r.call), d = state.declines.filter((x) => x.call === c.id).pop();
      return { call: c.id, title: c.readings[0].title, noticeSinceDecline: r.state, decline: cite(d.record), declinedOnVersion: cite(recordOf(c, r.declinedOn).record), latestVersion: cite(recordOf(c, r.latest).record) }; }),
    notChecked: q4.map((r) => { const name = nameOf.get(r.source), last = lastRead(name);
      return { source: name, lastReadWithoutErrors: r.lastOk ? String(r.lastOk).slice(0, 10) : null, ...(last ? { cite: cite(last.record) } : {}) }; }),
    standing: q5.map((r) => show(r.call)),
    rules: ['new: open, fits the brief, and no review has shown it yet', 'changed: shown in an earlier review, and its notice changed since',
      'declined with noticeSinceDecline "unchanged": never propose it again; "changed": it may be shown once more, as changed',
      'notChecked: say the source was not checked; never say it has nothing new', 'standing: every call that is open today and fits',
      'Cite each value with the cite next to it'],
  };
  return { out, cited: [...cited] };
}
