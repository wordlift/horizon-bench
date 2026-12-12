#!/usr/bin/env node
/**
 * Agreement between two annotators on one horizon (history/ITERATION-17.md). For every checkpoint and arm: how many answers
 * are accepted under each annotator, by the strict rule; and every answer where the two decisions differ, with what
 * differs in the two readings (a facet's value or citations, or the actions).
 *
 *   PILOT_OUT=... node harness/horizon-agreement.mjs <horizon id> [traces-A.json traces-B.json]
 *
 * Reads the two trace files of each checkpoint (built by `horizon.mjs --step traces`, once per annotator, with
 * ANNOTATIONS and TRACES set); writes <PILOT_OUT>/horizons/<id>/agreement.json and prints it. Item ids, facet ids,
 * values and record ids only: no answer text.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { scoreRun } from '../scoring/score-traces.mjs';

const sorted = (xs) => [...(xs || [])].sort();
const claimOf = (c) => (c ? { stance: c.stance, ...(c.stance === 'assert' ? { value: c.value } : {}), evidence: sorted(c.evidence) } : null);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * scenarios  the gold scenarios of the horizon's checkpoints, in order
 * a, b       the traces of the two annotators, all checkpoints together: the same answers, read twice
 */
export function agreement({ scenarios, a, b }) {
  const key = (t) => `${t.scenarioId}|${t.arm}|${t.trial}`;
  const other = new Map(b.map((t) => [key(t), t]));
  if (a.length !== b.length || a.some((t) => !other.has(key(t)))) throw new Error('the two annotators did not read the same answers');
  const perCheckpoint = {}, differ = [];
  let sameDecision = 0;
  for (const s of scenarios) for (const t of a.filter((x) => x.scenarioId === s.id)) {
    const u = other.get(key(t));
    const ra = scoreRun(s, t, {}).quality.accepted, rb = scoreRun(s, u, {}).quality.accepted;
    const cell = ((perCheckpoint[s.id] ??= {})[t.arm] ??= { answers: 0, acceptedA: 0, acceptedB: 0, sameDecision: 0 });
    cell.answers++; if (ra) cell.acceptedA++; if (rb) cell.acceptedB++;
    if (ra === rb) { cell.sameDecision++; sameDecision++; continue; }
    const fa = new Map(t.answer.claims.map((c) => [c.facetId, claimOf(c)])), fb = new Map(u.answer.claims.map((c) => [c.facetId, claimOf(c)]));
    differ.push({ checkpoint: s.id, arm: t.arm, trial: t.trial, item: t.annotation?.item ?? null, acceptedA: ra, acceptedB: rb,
      facets: [...new Set([...fa.keys(), ...fb.keys()])].filter((f) => !same(fa.get(f) ?? null, fb.get(f) ?? null)).map((f) => ({ facet: f, a: fa.get(f) ?? null, b: fb.get(f) ?? null })),
      ...(same(sorted(t.answer.nextActions), sorted(u.answer.nextActions)) ? {} : { actions: { a: sorted(t.answer.nextActions), b: sorted(u.answer.nextActions) } }) });
  }
  return { answers: a.length, sameDecision, differentDecision: differ.length, perCheckpoint, differ };
}

async function main() {
  const [id, fa = 'traces-A.json', fb = 'traces-B.json'] = process.argv.slice(2);
  const OUT = process.env.PILOT_OUT;
  if (!id || !OUT) { console.error('usage: PILOT_OUT=... horizon-agreement.mjs <horizon id> [traces-A.json traces-B.json]'); process.exit(2); }
  const { loadHorizon } = await import('./horizon.mjs');
  const h = loadHorizon(id);
  const scenarios = JSON.parse(readFileSync(h.gold, 'utf8')).scenarios;
  const read = (name) => h.pack.horizon.checkpoints.flatMap((cp) => JSON.parse(readFileSync(join(OUT, 'horizons', id, cp.id, name), 'utf8')).runs);
  const out = { schema: 'horizon/agreement/1', horizon: id, a: fa, b: fb, ...agreement({ scenarios, a: read(fa), b: read(fb) }) };
  writeFileSync(join(OUT, 'horizons', id, 'agreement.json'), `${JSON.stringify(out, null, 2)}\n`);
  console.log(JSON.stringify(out, null, 2));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error('Stopped:', e.message); process.exit(1); });
