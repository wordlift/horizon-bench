import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmp, json } from '../scripts/support.mjs';
import { runExample } from '../examples/run-example.mjs';

test('the example runs the whole pipeline offline: worlds, blind packet, two readings, scores, agreement', async () => {
  const out = tmp('example');
  try {
    const { results, agreement } = await runExample(out, () => {});
    const id = 'deal-over-a-quarter-v3', dir = join(out, 'horizons', id);
    const read = (p) => JSON.parse(readFileSync(join(dir, p), 'utf8'));
    // What the hand-written answers were written to show.
    const strict = (who, arm) => results[who].arms[arm], extra = (who, arm) => results[who].armsExtraCitationsAllowed[arm];
    assert.equal(strict('A', 'kg_lookup_pruned').checkpointsAccepted, 6);
    assert.equal(strict('A', 'kg_lookup_pruned').allTrialsPass, true);
    assert.equal(strict('A', 'no_kg').checkpointsAccepted, 3);
    assert.equal(strict('A', 'no_kg').firstFailed, `${id}-c2`);
    assert.equal(strict('B', 'kg_lookup_pruned').checkpointsAccepted, 5, 'reader B wrote one more citation: the strict rule rejects it');
    assert.equal(extra('B', 'kg_lookup_pruned').checkpointsAccepted, 6, 'and the extra-citations reading accepts it');
    assert.deepEqual([agreement.answers, agreement.sameDecision, agreement.differentDecision], [12, 11, 1]);
    // Carry-forward: the keyword arm never asked first, so its later worlds have no decision record.
    const has = (arm, cp, rec) => read(`worlds/trial-1__${arm}__${id}-${cp}.json`).records.some((r) => r.id === rec);
    assert.equal(has('no_kg', 'c4', 'mem:d2101-decision'), false);
    assert.equal(has('kg_lookup_pruned', 'c4', 'mem:d2101-decision'), true);
    assert.equal(has('no_kg', 'c4', 'conv:c2-person'), true);
    // Blind: an item shows the question and the answer, never the arm or the trial.
    const queue = read('packet/queue.json'), guide = read('packet/guide.json');
    assert.equal(queue.length, 12);
    for (const q of queue) assert.deepEqual(Object.keys(q).sort(), ['answer', 'item', 'prompt', 'scenarioId']);
    assert.ok(guide.rules.length >= 5 && guide.conventions.length > 7 && guide.facets && guide.actions);
    // A trace built from a hand-written answer is never marked as measured.
    assert.ok(read(`${id}-c1/traces-A.json`).runs.every((t) => t.mode === 'simulated'));
  } finally { rmSync(out, { recursive: true, force: true }); }
});

test('the example files say what they are', () => {
  for (const f of ['answers.json', 'annotations-A.json', 'annotations-B.json']) assert.match(json(`examples/${f}`).note, /^EXAMPLE DATA\./);
});
