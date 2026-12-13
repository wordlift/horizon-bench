#!/usr/bin/env node
/**
 * The two final worlds as linked data: the graph a memory arm reads, written as JSON-LD and N-Triples.
 *
 *   node scripts/linked-data.mjs --write     # write linked-data/
 *   node scripts/linked-data.mjs --check     # fail when linked-data/ differs from what the scenarios give
 *
 * Every IRI is a hash IRI on the published file, so it resolves to the document that describes it. The base is
 * LINKED_DATA_BASE (default: the dataset on Hugging Face). The graph is the one harness/graph-wograph.mjs loads,
 * at the last checkpoint, with the review state of the research scenario; no graph server is needed.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BASE = process.env.LINKED_DATA_BASE || 'https://huggingface.co/datasets/WordLift/horizon-bench/resolve/main/linked-data/';
const HORIZONS = ['deal-over-a-quarter-v3', 'research-opportunities-v3'];
const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';
const RDFS = 'http://www.w3.org/2000/01/rdf-schema#';
const XSD_STRING = 'http://www.w3.org/2001/XMLSchema#string';

if (process.argv[2] === '--one') {
  const { buildGraph, NS } = await import(join(ROOT, 'harness/graph-wograph.mjs'));
  await new Promise((done) => process.stdout.write(JSON.stringify({ ns: NS, graph: buildGraph()['@graph'] }), done));
  process.exit(0);
}

function graphOf(h) {
  const env = { ...process.env, PILOT_PACK: `scenarios/horizons/${h}.json`, PILOT_GOLD: `gold/horizons/${h}.json`, PILOT_ARMS: 'kg_lookup_fixes', PILOT_OUT: '' };
  delete env.PILOT_AS_OF;
  const run = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--one'], { cwd: ROOT, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (run.status !== 0) throw new Error(`${h}: ${run.stderr}`);
  const { ns, graph } = JSON.parse(run.stdout);
  const vocab = ns + 'vocab#';
  // Vocabulary terms resolve to vocab.ttl, everything else to the scenario's own file.
  const move = (iri) => (iri.startsWith(vocab) ? `${BASE}vocab.ttl#${iri.slice(vocab.length)}` : iri.startsWith(ns) ? `${BASE}${h}.jsonld#${iri.slice(ns.length)}` : iri);
  const value = (v) => (v && typeof v === 'object' ? (v['@id'] ? { '@id': move(v['@id']) } : { ...v, '@type': move(v['@type']) }) : v);
  return { vocab, nodes: graph.map((n) => Object.fromEntries(Object.entries(n).map(([k, v]) => (k === '@id' ? [k, move(v)]
    : k === '@type' ? [k, [].concat(v).map(move)] : [move(k), Array.isArray(v) ? v.map(value) : value(v)])))) };
}

const esc = (s) => String(s).replace(/[\\"\n\r\t]/g, (c) => ({ '\\': '\\\\', '"': '\\"', '\n': '\\n', '\r': '\\r', '\t': '\\t' }[c]));
function triples(nodes) {
  const out = [];
  for (const n of nodes) {
    for (const t of n['@type'] || []) out.push(`<${n['@id']}> <${RDF_TYPE}> <${t}> .`);
    for (const [p, v] of Object.entries(n)) {
      if (p.startsWith('@')) continue;
      for (const x of [].concat(v)) {
        out.push(`<${n['@id']}> <${p}> ${x && typeof x === 'object' ? (x['@id'] ? `<${x['@id']}>` : `"${esc(x['@value'])}"^^<${x['@type']}>`) : `"${esc(x)}"`} .`);
      }
    }
  }
  return [...new Set(out)].sort().join('\n') + '\n';
}

const files = {};
const terms = { classes: new Set(), properties: new Set() };
for (const h of HORIZONS) {
  const { nodes } = graphOf(h);
  files[`${h}.jsonld`] = JSON.stringify({ '@graph': nodes }, null, 1) + '\n';
  files[`${h}.nt`] = triples(nodes);
  for (const n of nodes) {
    for (const t of n['@type'] || []) if (t.startsWith(`${BASE}vocab.ttl#`)) terms.classes.add(t.split('#')[1]);
    for (const p of Object.keys(n)) if (p.startsWith(`${BASE}vocab.ttl#`)) terms.properties.add(p.split('#')[1]);
  }
}
const words = (t) => t.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
files['vocab.ttl'] = [`@prefix rdfs: <${RDFS}> .`, '@prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .', `@prefix hv: <${BASE}vocab.ttl#> .`, '',
  '# The benchmark\'s own terms, listed so that each one resolves. They name what a record states; they carry no axioms.',
  '# The research scenario also uses the ontology in research-design/ontology.ttl.', '',
  ...[...terms.classes].sort().map((c) => `hv:${c} a rdfs:Class ; rdfs:label "${words(c)}" .`), '',
  ...[...terms.properties].sort().map((p) => `hv:${p} a rdf:Property ; rdfs:label "${words(p)}" .`), ''].join('\n');

const dir = join(ROOT, 'linked-data');
if (process.argv[2] === '--write') {
  mkdirSync(dir, { recursive: true });
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  for (const [name, text] of Object.entries(files)) console.log(`${name}: ${text.split('\n').length - 1} lines`);
} else if (process.argv[2] === '--check') {
  for (const [name, text] of Object.entries(files)) {
    const path = join(dir, name);
    if (!existsSync(path) || readFileSync(path, 'utf8') !== text) { console.error(`linked-data/${name} differs: run node scripts/linked-data.mjs --write`); process.exit(1); }
  }
  console.log('linked-data/ matches the scenarios');
} else { console.error('Use --write or --check'); process.exit(2); }
