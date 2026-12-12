#!/usr/bin/env node
/**
 * The reference graph adapter: the world of a checkpoint, admitted into a DISPOSABLE WoGraph dataset for the memory
 * arms. As it ran, without the parts that served other experiments (see README, "What was left out").
 *
 * Admission rule: every structured fact restates what its source record says, nothing more, and points back to that
 * record (prov:wasDerivedFrom). The record itself is also stored with its text, time and revision, so every arm can
 * see exactly the same evidence. No derived answers.
 *
 *   node harness/graph-wograph.mjs setup      # create dataset + ChunkSet, load, wait for search
 *   node harness/graph-wograph.mjs check      # triples and search readiness
 *   node harness/graph-wograph.mjs teardown   # delete ChunkSet and dataset
 *
 * It only ever touches the dataset with the fixed slug below, which must end in -test.
 *
 * What it assumes of the graph server (docs/INTERFACE.md says how to replace it):
 *   WOGRAPH_API (default http://127.0.0.1:18082), no authentication: a local, disposable instance
 *   GET  /dataset?page=0&size=100                      the datasets
 *   POST /dataset                                      create { slug, namespace, managed, ldPublish }
 *   POST /dataset/{id}/entity                          load JSON-LD
 *   POST /dataset/{id}/sparql                          SPARQL 1.1 SELECT / ASK, sparql-results+json
 *   PUT  /datasets/{id}/chunksets/{name}               a ChunkSet over the records' text, vector model `embeddinggemma`
 *   POST /graphql  (x-dataset-slug)                    entitySearch over that ChunkSet: semantic search
 *   DELETE of the ChunkSet and of the dataset
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { asOf, expandAdmission, admittedIn } from './time-slice.mjs';
import { PACK, GOLD_URL, WORLD } from './world.mjs';
import { teamNodes, opportunityNodes, reviewStateWanted } from './production-state.mjs';

export { PACK, GOLD_URL, WORLD };
export const API = process.env.WOGRAPH_API || 'http://127.0.0.1:18082';
export const SLUG = 'horizon-bench-test';
export const CHUNKSET = 'pilot-records';
export const NS = 'https://example.org/horizon-bench/';
const EV = NS + 'vocab#';
// Run state and raw outputs live outside the repository: PILOT_OUT (required for setup/run).
const OUT = process.env.PILOT_OUT || '';
const STATE = new URL(`file://${OUT || '/nonexistent'}/state.json`);

export const recordIri = (id) => `${NS}record/${id.replace(':', '-')}`;
const S = (p) => `http://schema.org/${p}`;
const P = (p) => `http://www.w3.org/ns/prov#${p}`;
const X = (p) => `${EV}${p}`;
const XSD = 'http://www.w3.org/2001/XMLSchema#';
const RDFS = 'http://www.w3.org/2000/01/rdf-schema#';
const lit = (v) => (typeof v === 'number' ? { '@value': String(v), '@type': XSD + (Number.isInteger(v) ? 'integer' : 'decimal') }
  : typeof v === 'boolean' ? { '@value': String(v), '@type': XSD + 'boolean' } : v);

/**
 * Linked records. Two entities are linked when their source records name the same identifier (a deal, customer,
 * invoice, rep or plan code such as D101, C606, I303, R1, PLAN-BETA, GAMMA). Computed from the record texts, not
 * chosen by hand. EUR and URL(S) are units, not identifiers.
 */
const NOT_IDS = new Set(['EUR', 'URL', 'URLS']);
export const idsIn = (text) => new Set([...String(text).matchAll(/\b(?:[A-Z]{1,3}\d{1,4}|[A-Z]+(?:-[A-Z]+)+|[A-Z]{4,})\b/g)].map((m) => m[0]).filter((x) => !NOT_IDS.has(x)));
export function links(pack = PACK) {
  const text = new Map(pack.records.map((r) => [r.id, r.text]));
  const ents = ADMITTED.map(([path, , , , source]) => ({ path, ids: idsIn(text.get(source)) }));
  const out = new Map(ents.map((e) => [e.path, new Set()]));
  for (const a of ents) for (const b of ents) if (a.path !== b.path && [...a.ids].some((x) => b.ids.has(x))) out.get(a.path).add(b.path);
  return out;
}
/**
 * Mention spans for resolve(), from the question text only. A span is any entity name or alias found verbatim
 * (case-insensitive, whole word), or any identifier token (idsIn) even when no entity has it, so resolve() can
 * answer unresolved. Longer spans win; no overlaps.
 */
export function spansIn(text) {
  const out = [], low = text.toLowerCase(), word = (c) => c !== undefined && /[\p{L}\p{N}]/u.test(c);
  const add = (start, end) => { if (!word(text[start - 1]) && !word(text[end]) && !out.some((x) => start < x.end && end > x.start)) out.push({ text: text.slice(start, end), start, end }); };
  const forms = [...new Set([...resolveEntities().flatMap((e) => [e.name, ...e.aliases]), ...idsIn(text)])].sort((a, b) => b.length - a.length);
  for (const f of forms) { const l = f.toLowerCase(); for (let i = low.indexOf(l); i >= 0; i = low.indexOf(l, i + 1)) add(i, i + l.length); }
  return out.sort((a, b) => a.start - b.start);
}
/** The entity list sent to resolve() as its inline dataset (fictional sandbox data only). */
export function resolveEntities(pack = PACK) {
  const rec = new Map(pack.records.map((r) => [r.id, r]));
  return ADMITTED.map(([path, types, name, props, source]) => {
    const t = rec.get(source).text;
    const aliases = [...new Set([...idsIn(t), ...Object.entries(props).filter(([k]) => /sku$/i.test(k)).map(([, v]) => String(v))])].filter((a) => a !== name);
    return { id: NS + path, name, aliases, description: t, types: types.map((x) => x.replace(/^.*[#/]/, '')) };
  });
}

/**
 * Structured facts per record: [entity path, types, name, {property: value}, source record id]. A horizon pack brings
 * them as data (its `admission` array). At PILOT_AS_OF only the facts of the records observed by then are admitted.
 */
const ADMISSION = expandAdmission(PACK.admission || [], EV);
if (asOf()) ADMISSION.splice(0, ADMISSION.length, ...admittedIn(ADMISSION, PACK));
/**
 * A statement not shared with the team (sharedWithTeam false, e.g. a private direct message) never reaches the
 * team's graph. The source search still finds it; the graph, its links and the resolve() entity list never hold it.
 */
export const PRIVATE_SOURCES = new Set(ADMISSION.filter((a) => a[3][X('sharedWithTeam')] === false).map((a) => a[4]));
/** The admission rows that reach the graph. */
export const ADMITTED = ADMISSION.filter((a) => !PRIVATE_SOURCES.has(a[4]));
/** Records the memory keeps. A record with inMemory false, or not shared with the team: the source search finds it, the graph never holds it. */
export const KEPT = (pack = PACK) => pack.records.filter((r) => r.inMemory !== false && !PRIVATE_SOURCES.has(r.id));

// The review state of research opportunities is in the graph of the arm that has the review tool only.
const REVIEW_STATE = reviewStateWanted();
export function buildGraph(pack = PACK) {
  const nodes = KEPT(pack).map((r) => ({
    '@id': recordIri(r.id), '@type': [X('SourceRecord'), P('Entity')],
    [S('identifier')]: r.id, [S('text')]: r.text, [RDFS + 'label']: r.id,
    [X('sourceSystem')]: r.sourceSystem, [X('sourceRevision')]: r.sourceRevision,
    [P('generatedAtTime')]: { '@value': r.observedAt, '@type': XSD + 'dateTime' },
  }));
  const ids = new Set(KEPT(pack).map((r) => r.id));
  for (const [path, types, name, props, source] of ADMITTED) {
    if (!ids.has(source)) throw new Error(`Admission cites unknown or forgotten record ${source}`);
    const node = { '@id': NS + path, '@type': types, [S('name')]: name, [RDFS + 'label']: name, [P('wasDerivedFrom')]: { '@id': recordIri(source) } };
    for (const [k, v] of Object.entries(props)) node[k] = Array.isArray(v) ? v.map(lit) : lit(v);
    nodes.push(node);
  }
  // Linked records: IRI links only, so entity lookups never match them.
  const L = links(pack);
  for (const n of nodes) { const path = n['@id'].startsWith(NS) ? n['@id'].slice(NS.length) : null; const to = path && L.get(path);
    if (to && to.size) n[X('linkedTo')] = [...to].map((x) => ({ '@id': NS + x })); }
  // What colleagues said, as team statements; and, for the arm with the review tool, the review state of research
  // opportunities (production-state.mjs). Neither is an admitted fact of a record: no link, no resolve() entry.
  nodes.push(...teamNodes(pack, NS));
  if (pack.opportunities && REVIEW_STATE) nodes.push(...opportunityNodes(pack, recordIri));
  // Admission must cover every record and only the pack's records.
  const covered = new Set(ADMITTED.map((a) => a[4]));
  for (const r of KEPT(pack)) if (!covered.has(r.id)) throw new Error(`Record ${r.id} has no admitted facts`);
  return { '@graph': nodes };
}

async function http(path, init = {}) {
  const res = await fetch(API + path, init);
  const text = await res.text();
  if (!res.ok) throw new Error(`${init.method || 'GET'} ${path}: HTTP ${res.status} ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}
export async function findDataset() {
  const res = await http('/dataset?page=0&size=100');
  return (res.content || res).find((d) => d.slug === SLUG) || null;
}
export const sparql = (id, q) => http(`/dataset/${id}/sparql`, { method: 'POST', body: q,
  headers: { 'content-type': 'application/sparql-query', accept: 'application/sparql-results+json' } });
export async function search(id, text, rows = 5) {
  const body = JSON.stringify({ query: `query($q: String!) { entitySearch(rows: ${rows}, query: { search: { string: $q, chunkset: "${CHUNKSET}" } }) `
    + '{ score: float(name: "_:score") entity: ref(name: "seovoc:isChunkOf") text: string(name: "seovoc:text") } }', variables: { q: text } });
  const out = await http('/graphql', { method: 'POST', body, headers: { 'content-type': 'application/json', accept: 'application/json', 'x-dataset-slug': id } });
  if (out.errors?.length) throw new Error('search: ' + JSON.stringify(out.errors).slice(0, 200));
  return (out.data?.entitySearch || []).filter((x) => x && x.entity);
}

async function setup() {
  if (!SLUG.endsWith('-test')) throw new Error('slug must end in -test');
  let ds = await findDataset();
  if (!ds) ds = await http('/dataset', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ slug: SLUG, namespace: NS, managed: false, ldPublish: false }) });
  if (ds.slug !== SLUG || !/^[0-9a-f]{24}$/.test(ds.id)) throw new Error('unexpected dataset response');
  await http(`/dataset/${ds.id}/entity`, { method: 'POST', headers: { 'content-type': 'application/ld+json', accept: 'application/ld+json' }, body: JSON.stringify(buildGraph()) });
  await http(`/datasets/${ds.id}/chunksets/${CHUNKSET}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
    entityFilters: `[] <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> <${X('SourceRecord')}> .`,
    chunkProperties: [S('text')], indexProperties: [], vectorModel: 'embeddinggemma', chunkingStrategy: 'target-size-with-overlap' }) });
  const t0 = Date.now();
  let n = 0;
  while (Date.now() - t0 < 120000) {
    try { n = (await search(ds.id, 'PLAN-BETA price', 5)).length; } catch { n = 0; }
    if (n > 0) break;
    await new Promise((r) => setTimeout(r, 2000));
  }
  mkdirSync(dirname(STATE.pathname), { recursive: true });
  writeFileSync(STATE, JSON.stringify({ dataset: ds.id, slug: SLUG, chunkset: CHUNKSET, readyMs: Date.now() - t0, searchReady: n > 0, ...(WORLD ? { world: WORLD } : {}) }, null, 2));
  console.log(JSON.stringify({ dataset: ds.id, triples: await triples(ds.id), searchReady: n > 0, readyMs: Date.now() - t0 }));
}
const triples = async (id) => Number((await sparql(id, 'SELECT (COUNT(*) AS ?n) WHERE { ?s ?p ?o }')).results.bindings[0].n.value);
async function teardown() {
  const ds = await findDataset();
  if (!ds) return console.log('no dataset');
  try { await http(`/datasets/${ds.id}/chunksets/${CHUNKSET}`, { method: 'DELETE' }); } catch (e) { console.log('chunkset:', e.message); }
  await http(`/dataset/${ds.id}`, { method: 'DELETE' });
  console.log(JSON.stringify({ deleted: ds.id, slug: SLUG, stillThere: !!(await findDataset()) }));
}
export const state = () => (existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : null);

if (import.meta.url === `file://${process.argv[1]}`) {
  const cmd = process.argv[2];
  const run = { setup, teardown, check: async () => { const ds = await findDataset(); console.log(ds ? JSON.stringify({ dataset: ds.id, triples: await triples(ds.id), hits: (await search(ds.id, 'PLAN-BETA price')).length }) : 'none'); } }[cmd];
  if (!run) { console.error('usage: setup | check | teardown'); process.exit(2); }
  run().catch((e) => { console.error('Stopped:', e.message); process.exit(1); });
}
