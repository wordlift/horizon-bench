#!/usr/bin/env node
/**
 * Assemble the folder published as the dataset on Hugging Face: node scripts/hf-dataset.mjs <empty folder outside the repository>
 * It copies the data of this repository and writes two flat files for the dataset viewer. It uploads nothing.
 */
import { readFileSync, writeFileSync, mkdirSync, cpSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve, relative } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = process.argv[2] && resolve(process.argv[2]);
if (!out) { console.error('Give the folder to write'); process.exit(2); }
if (!relative(ROOT, out).startsWith('..')) { console.error('The folder must be outside the repository'); process.exit(2); }
if (existsSync(out) && readdirSync(out).length) { console.error('The folder must be empty'); process.exit(2); }
mkdirSync(join(out, 'data'), { recursive: true });

for (const [from, to] of [['scenarios/horizons', 'scenarios'], ['gold/horizons', 'gold'], ['linked-data', 'linked-data'], ['research-design', 'research-design'],
  ['history/results', 'results'], ['harness/annotation-guide.json', 'annotation-guide.json'], ['LICENSE-DATA', 'LICENSE'], ['huggingface/README.md', 'README.md']]) {
  cpSync(join(ROOT, from), join(out, to), { recursive: true });
}

const read = (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));
const checkpoints = [], records = [];
for (const file of readdirSync(join(ROOT, 'scenarios/horizons')).sort()) {
  const pack = read(`scenarios/horizons/${file}`), h = pack.horizon;
  const gold = new Map(read(`gold/horizons/${file}`).scenarios.map((s) => [s.id, s]));
  for (const c of h.checkpoints) {
    const g = gold.get(c.id);
    checkpoints.push({ horizon: h.id, checkpoint: c.id, week: c.week, at: c.at, prompt: c.prompt, tests: c.tests,
      expected: JSON.stringify(g.facets), required_next_actions: g.requiredNextActions || [], forbidden_next_actions: g.forbiddenNextActions || [] });
  }
  for (const r of pack.records) {
    records.push({ horizon: h.id, id: r.id, source_system: r.sourceSystem, observed_at: r.observedAt, text: r.text,
      in_memory: r.inMemory !== false, team_memory: r.teamMemory === true, earned: Boolean(r.requires) });
  }
}
const lines = (rows) => rows.map((r) => JSON.stringify(r)).join('\n') + '\n';
writeFileSync(join(out, 'data/checkpoints.jsonl'), lines(checkpoints));
writeFileSync(join(out, 'data/records.jsonl'), lines(records));
console.log(`${checkpoints.length} check-ins, ${records.length} records, written to ${out}`);
