import test from 'node:test';
import assert from 'node:assert/strict';
import { evalIn, json } from '../scripts/support.mjs';

const world = (id, arm, n) => { const cp = json(`scenarios/horizons/${id}.json`).horizon.checkpoints.at(n); return { PILOT_PACK: `scenarios/horizons/${id}.json`, PILOT_GOLD: `gold/horizons/${id}.json`, PILOT_AS_OF: cp.at, PILOT_ARMS: arm, PILOT_ITERATION: '18' }; };
const SPECS = `const t = await import('./harness/tools.mjs'); console.log(JSON.stringify(Object.fromEntries(['no_kg','kg_lookup_norules','kg_lookup_pruned','kg_lookup_fixes'].map((a) => [a, t.toolSpecs(a).map((s) => s.function.name)]))));`;

test('the arms differ only in their tools', () => {
  const deal = evalIn(world('deal-over-a-quarter-v3', 'no_kg', -1), SPECS), research = evalIn(world('research-opportunities-v3', 'no_kg', -1), SPECS);
  assert.deepEqual(deal.no_kg, ['search_sources', 'get_source', 'record_decision']);
  assert.deepEqual(deal.kg_lookup_norules, ['kg_search', 'kg_lookup', 'kg_sparql', 'catalogue_feature', 'record_decision', 'crm_deal_contacts']);
  assert.deepEqual(deal.kg_lookup_pruned, deal.kg_lookup_norules);
  assert.deepEqual(deal.kg_lookup_fixes, deal.kg_lookup_norules, 'the review tool exists only where the world has opportunities');
  assert.deepEqual(research.kg_lookup_fixes, ['kg_search', 'kg_lookup', 'kg_sparql', 'catalogue_feature', 'record_decision', 'opportunities_review']);
  assert.deepEqual(research.kg_lookup_pruned, ['kg_search', 'kg_lookup', 'kg_sparql', 'catalogue_feature', 'record_decision']);
});

const GRAPH = `const g = await import('./harness/graph-wograph.mjs'); const n = g.buildGraph()['@graph']; const ids = new Set(n.map((x) => x['@id']));
console.log(JSON.stringify({ nodes: n.length, records: n.filter((x) => x['@type']?.includes(g.NS + 'vocab#SourceRecord')).length,
  has: Object.fromEntries(process.argv.slice(1).map((r) => [r, ids.has(g.recordIri(r))])), slug: g.SLUG,
  derived: n.filter((x) => x['http://www.w3.org/ns/prov#wasDerivedFrom']).every((x) => ids.has(x['http://www.w3.org/ns/prov#wasDerivedFrom']['@id'])) }));`;

test('the graph of a world: every fact points at its record; what memory does not keep is not there', () => {
  const deal = evalIn(world('deal-over-a-quarter-v3', 'kg_lookup_pruned', -1), GRAPH.replace('process.argv.slice(1)', JSON.stringify(['crm:d2101', 'crm:contact-p2102', 'mail:alder-contact-change', 'team:d2101-contact'])));
  assert.equal(deal.slug, 'horizon-bench-test');
  assert.equal(deal.nodes, 567);
  assert.ok(deal.derived);
  assert.deepEqual(deal.has, { 'crm:d2101': true, 'crm:contact-p2102': false, 'mail:alder-contact-change': false, 'team:d2101-contact': false },
    'contacts and that email are read live or not kept; a team statement is a statement node, not a source record');
  const first = evalIn(world('deal-over-a-quarter-v3', 'kg_lookup_pruned', 0), GRAPH.replace('process.argv.slice(1)', '[]'));
  assert.ok(first.nodes < deal.nodes, 'an earlier checkpoint has a smaller graph');
});

test('the review state is in the graph of the arm that has the review tool, and only there', () => {
  const n = (arm) => evalIn(world('research-opportunities-v3', arm, -1), GRAPH.replace('process.argv.slice(1)', '[]')).nodes;
  assert.equal(n('kg_lookup_pruned'), 616);
  assert.equal(n('kg_lookup_fixes'), 1158);
});

test('the review of each checkpoint, computed from the state, is the one the scenario declares', () => {
  const out = evalIn({}, `const p = await import('./harness/production-state.mjs'); import { readFileSync } from 'node:fs';
    const pack = JSON.parse(readFileSync('scenarios/horizons/research-opportunities-v3.json', 'utf8'));
    console.log(JSON.stringify({ queries: Object.keys(p.reviewQueries()), reviews: pack.opportunities.reviews.length, calls: p.opportunityState(pack).calls.length }));`);
  assert.deepEqual(out.queries, ['Q1', 'Q2', 'Q3', 'Q4', 'Q5']);
  assert.equal(out.reviews, 5);
  assert.ok(out.calls > 5);
});
