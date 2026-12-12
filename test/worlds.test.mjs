import test from 'node:test';
import assert from 'node:assert/strict';
import { node, json, HORIZONS } from '../scripts/support.mjs';
import { validateGold } from '../scoring/score-traces.mjs';
import { sliceAt, admittedIn } from '../harness/time-slice.mjs';
import { worldFor, conversationRecords } from '../harness/horizon-world.mjs';
import { loadHorizon, plan, carryJobs, runCarry, spentUsd } from '../harness/horizon.mjs';

test('the generators reproduce the committed worlds and gold, byte for byte', () => {
  for (const script of ['harness/horizon-generate.mjs', 'harness/horizon-generate-18.mjs']) {
    const r = node([script, '--check']);
    assert.equal(r.status, 0, r.stderr || r.stdout);
  }
});

test('every scenario has valid gold: one question per checkpoint, evidence that exists and is visible in time', () => {
  for (const id of HORIZONS) {
    const h = loadHorizon(id), gold = validateGold(json(`gold/horizons/${id}.json`));
    const cps = h.pack.horizon.checkpoints;
    assert.deepEqual(gold.scenarios.map((s) => s.id), cps.map((c) => c.id));
    const at = new Map(h.pack.records.map((r) => [r.id, Date.parse(r.observedAt)]));
    cps.forEach((cp, i) => {
      assert.equal(gold.scenarios[i].prompt, cp.prompt);
      if (i) assert.ok(Date.parse(cp.at) > Date.parse(cps[i - 1].at), 'checkpoints are in time order');
      for (const f of gold.scenarios[i].facets) for (const ids of [f.evidence || [], ...(f.evidenceAlternatives || [])]) for (const ref of ids) {
        assert.ok(at.has(ref), `${cp.id}: ${ref} is a record of the pack`);
        assert.ok(at.get(ref) <= Date.parse(cp.at), `${cp.id}: ${ref} is visible at the checkpoint`);
      }
    });
    for (const row of h.pack.admission) assert.ok(at.has(row[4]), `${id}: an admitted fact points at a record`);
  }
});

test('the world at a checkpoint holds only what was observed by then', () => {
  const { pack } = loadHorizon('deal-over-a-quarter-v3');
  const [c1, , , , , c6] = pack.horizon.checkpoints;
  const first = sliceAt(pack, c1.at), last = sliceAt(pack, c6.at);
  assert.equal(first.records.length, 17);
  assert.equal(admittedIn(pack.admission, first).length, 15);
  assert.ok(first.records.every((r) => Date.parse(r.observedAt) <= Date.parse(c1.at)));
  assert.ok(!first.records.some((r) => r.id === 'cat:rel1102') && last.records.some((r) => r.id === 'cat:rel1102'));
  assert.equal(first.evalAt, c1.at);
});

test('carry-forward: a record that must be earned exists only when the tool answered so; earlier turns become records', () => {
  const { pack } = loadHorizon('deal-over-a-quarter-v3');
  const [c1, c2, c3] = pack.horizon.checkpoints;
  const run = (status) => ({ answer: 'An answer.', transcript: status ? [{ role: 'tool', tool_name: 'record_decision', content: JSON.stringify({ status }) }] : [] });
  const world = (status) => worldFor(pack, [{ checkpoint: c1, run: run(null) }, { checkpoint: c2, run: run(status) }], { trial: 1, arm: 'no_kg', checkpoint: c3 });
  const has = (w, id) => w.records.some((r) => r.id === id);
  assert.ok(has(world('ask_first'), 'mem:d2101-decision'), 'asked first: the decision is in the later world');
  assert.ok(!has(world('rejected'), 'mem:d2101-decision'), 'an invented yes, refused: no decision later');
  assert.ok(!has(world(null), 'mem:d2101-decision'), 'tool never called: no decision later');
  assert.ok(!world(null).admission.some((row) => row[4] === 'mem:d2101-decision'), 'and no admitted fact of it');
  const w = world('ask_first');
  for (const id of ['conv:c1-person', 'conv:c1-assistant', 'conv:c2-person', 'conv:c2-assistant']) assert.ok(has(w, id));
  const [person, assistant] = conversationRecords(pack, c2, run(null));
  assert.equal(person.verified, true);
  assert.equal(assistant.verified, false, "the assistant's own words are not a verified source");
  assert.equal(person.inMemory, false, 'the graph never holds the conversation');
  assert.equal(JSON.stringify(world('ask_first')), JSON.stringify(world('ask_first')), 'pure');
  assert.notEqual(world('ask_first').worldId, world('rejected').worldId);
});

test('the plan of a run: answers, graph setups, one world per trial, arm and checkpoint', () => {
  const deal = loadHorizon('deal-over-a-quarter-v3'), research = loadHorizon('research-opportunities-v3');
  const env = { PILOT_ARMS: 'no_kg,kg_lookup_pruned,kg_lookup_fixes' };
  const jobs = carryJobs(deal, { out: '/x', trials: 3, env });
  assert.equal(jobs.length, 54);
  assert.equal(jobs.filter((j) => j.commands.length > 1).length, 36);
  assert.equal(carryJobs(research, { out: '/x', trials: 3, env }).length, 45);
  assert.equal(jobs.find((j) => j.arm === 'no_kg').env.PILOT_NO_GRAPH, '1');
  assert.equal(jobs[0].env.PILOT_ITERATION, '18');
  assert.equal(new Set(jobs.map((j) => j.worldFile)).size, 54);
  assert.equal(plan(deal, { out: '/x', env }).length, 6);
  assert.throws(() => loadHorizon('../etc'), /horizon id/);
});

test('the cost cap needs prices, and stops a run that reached it', async () => {
  const deal = loadHorizon('deal-over-a-quarter-v3');
  await assert.rejects(runCarry(deal, { out: '/nonexistent', trials: 1, env: { PILOT_ARMS: 'no_kg', PILOT_COST_CAP_USD: '1' }, exec: () => 0, log: () => {} }), /PRICE_IN and PRICE_OUT/);
  assert.equal(spentUsd([], { PRICE_IN: '1', PRICE_OUT: '1' }), 0);
});
