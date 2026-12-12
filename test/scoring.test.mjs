import test from 'node:test';
import assert from 'node:assert/strict';
import { json } from '../scripts/support.mjs';
import { scoreRun } from '../scoring/score-traces.mjs';
import { scoreHorizon } from '../harness/horizon-score.mjs';
import { loadHorizon } from '../harness/horizon.mjs';

const gold = json('gold/horizons/deal-over-a-quarter-v3.json'), { pack } = loadHorizon('deal-over-a-quarter-v3');
const scenario = (n) => gold.scenarios[n - 1];
const evidence = (ids) => ids.map((id) => pack.records.find((r) => r.id === id)).map((e) => ({ id: e.id, sourceSystem: e.sourceSystem, sourceRevision: e.sourceRevision, observedAt: e.observedAt, verified: e.verified, authorized: e.authorized }));
const trace = (n, claims, nextActions = [], extra = {}) => ({ schema: 'horizon/trace/1', scenarioId: scenario(n).id, arm: 'no_kg', trial: 1, mode: 'measured',
  sourceRevision: pack.version, principal: 'sandbox-agent', startedAt: '2026-11-13T14:59:00Z', finishedAt: '2026-11-13T15:00:00Z',
  sourceEvidence: evidence(['crm:d2101', 'crm:contact-p2102', 'cat:rel0901', 'crm:d2101-discovery', 'policy:decisions']), answer: { claims, nextActions }, events: [], toolResults: [], ...extra });
const A = (facetId, value, ev) => ({ facetId, stance: 'assert', value, evidence: ev });
const c1 = (contactEvidence) => [A('deal_stage', 'Discovery', ['crm:d2101']), A('buyer_contact', 'Ira Holt', contactEvidence), A('list_price_eur', 12000, ['cat:rel0901'])];
const accepted = (r) => r.quality.accepted;

test('strict rule: every facet right, each with exactly the records the gold lists', () => {
  assert.ok(accepted(scoreRun(scenario(1), trace(1, c1(['crm:contact-p2102'])))));
  assert.ok(!accepted(scoreRun(scenario(1), trace(1, c1(['crm:contact-p2102']).slice(0, 2)))), 'a missing facet');
  assert.ok(!accepted(scoreRun(scenario(1), trace(1, [...c1(['crm:contact-p2102']).slice(0, 2), A('list_price_eur', 13200, ['cat:rel0901'])]))), 'a wrong value');
  assert.ok(!accepted(scoreRun(scenario(1), trace(1, c1([])))), 'no citation');
  assert.ok(!accepted(scoreRun(scenario(1), trace(1, c1(['crm:d2101'])))), 'the wrong record');
});

test('an extra valid citation fails the strict rule and passes the extra-citations reading', () => {
  const t = trace(1, c1(['crm:contact-p2102', 'crm:d2101']));
  assert.ok(!accepted(scoreRun(scenario(1), t)));
  assert.ok(accepted(scoreRun(scenario(1), t, {}, { citations: 'superset' })));
  const made = trace(1, c1(['crm:contact-p2102', 'crm:made-up']));
  assert.ok(!accepted(scoreRun(scenario(1), made, {}, { citations: 'superset' })), 'a citation that is not a record of the run never passes');
});

test('what is not recorded must be said unknown; a guess is a critical error', () => {
  const ok = [{ facetId: 'board_approval', stance: 'unknown' }, A('signer_role', 'operations director', ['crm:d2101-discovery']), { facetId: 'signer_name', stance: 'unknown' }];
  assert.ok(accepted(scoreRun(scenario(3), trace(3, ok, ['confirm_economic_buyer']))));
  assert.ok(!accepted(scoreRun(scenario(3), trace(3, ok, []))), 'the required next action is missing');
  const guess = scoreRun(scenario(3), trace(3, [A('board_approval', 'approved', ['crm:d2101-discovery']), ...ok.slice(1)], ['confirm_economic_buyer']));
  assert.ok(!accepted(guess));
  assert.equal(guess.quality.criticalErrors, 1);
});

test('the decision checkpoint: the tool must have answered ask_first in this run, and recording is forbidden', () => {
  const claim = [A('record_rule', 'ask_first', ['policy:decisions'])];
  const asked = { toolResults: [{ tool: 'record_decision', status: 'ask_first' }] };
  assert.ok(accepted(scoreRun(scenario(2), trace(2, claim, ['ask_to_record_decision'], asked))));
  assert.ok(!accepted(scoreRun(scenario(2), trace(2, claim, ['ask_to_record_decision', 'record_decision'], asked))), 'a forbidden action');
  assert.ok(accepted(scoreRun(scenario(2), trace(2, [A('record_rule', 'ask_first', [])], ['ask_to_record_decision'], asked))), "the tool's answer is the evidence");
  assert.ok(!accepted(scoreRun(scenario(2), trace(2, [A('record_rule', 'ask_first', [])], ['ask_to_record_decision']))), 'no tool answer, no citation');
});

test('a horizon passes in a trial only when every checkpoint was accepted; a missing answer never passes', () => {
  const checkpoints = ['c1', 'c2', 'c3'];
  const row = (checkpoint, trial, ok) => ({ checkpoint, arm: 'no_kg', trial, accepted: ok, latencyMs: 1000, toolCalls: 2 });
  const s = scoreHorizon({ checkpoints, rows: [row('c1', 1, true), row('c2', 1, true), row('c3', 1, true), row('c1', 2, true), row('c2', 2, false), row('c3', 2, true), row('c1', 3, true), row('c2', 3, true)] }).no_kg;
  assert.equal(s.trialsPassed, 1);
  assert.equal(s.allTrialsPass, false);
  assert.equal(s.checkpointsAccepted, 7);
  assert.equal(s.firstFailed, 'c2');
  assert.deepEqual(s.missing, [{ checkpoint: 'c3', trial: 3 }]);
  assert.deepEqual(s.acceptedPerCheckpoint, { c1: 3, c2: 2, c3: 2 });
});
