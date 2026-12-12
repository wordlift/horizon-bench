#!/usr/bin/env node
/**
 * Horizon scoring. The unit is the horizon, not the answer: a horizon is passed in a trial
 * only when every checkpoint of that trial was accepted, by the same strict rule as every other answer
 * (scoring/score-traces.mjs). Reported per arm, reliability first: do all trials pass.
 *
 *   PILOT_OUT=... node harness/horizon-score.mjs <horizon id>
 *
 * Reads <PILOT_OUT>/horizons/<id>/<checkpoint>/traces.json (TRACES picks another name) and, when kept, the raw runs
 * beside it; writes <PILOT_OUT>/horizons/<id>/horizon-results.json (RESULTS picks another name) and prints it.
 *
 * Next to the strict figures and never instead of them: `armsExtraCitationsAllowed`, the same measures when an
 * answer may cite more valid records than the gold lists (score-traces.mjs `citations: 'superset'`); and the model
 * cost per horizon, from the token counts of the raw runs at PRICE_IN / PRICE_OUT (USD per 1M tokens).
 */
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';

const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const round = (x, d = 3) => +x.toFixed(d);

/**
 * checkpoints  the horizon's checkpoint ids, in order
 * rows         one per scored answer: { checkpoint, arm, trial, accepted, latencyMs, toolCalls, costUsd }
 *              (toolCalls: the calls the model wrote itself; null when the raw run was not kept;
 *              costUsd: the model cost of the answer; absent or null when no price was given)
 * An answer that is missing counts as not accepted and is listed, so a half-finished run can never pass.
 */
export function scoreHorizon({ checkpoints, rows }) {
  const known = new Set(checkpoints);
  for (const r of rows) if (!known.has(r.checkpoint)) throw new Error(`row for an unknown checkpoint: ${r.checkpoint}`);
  const out = {};
  for (const arm of [...new Set(rows.map((r) => r.arm))].sort()) {
    const mine = rows.filter((r) => r.arm === arm);
    const trials = [...new Set(mine.map((r) => r.trial))].sort((a, b) => a - b);
    const at = (cp, trial) => mine.filter((r) => r.checkpoint === cp && r.trial === trial);
    const missing = [];
    const perTrial = trials.map((trial) => {
      const cells = checkpoints.map((cp) => {
        const found = at(cp, trial);
        if (found.length > 1) throw new Error(`more than one answer for ${cp}, ${arm}, trial ${trial}`);
        if (!found.length) missing.push({ checkpoint: cp, trial });
        return found[0] || null;
      });
      const ok = cells.map((c) => !!c?.accepted);
      const firstFailed = checkpoints[ok.indexOf(false)] ?? null;
      const tools = cells.map((c) => c?.toolCalls), costs = cells.map((c) => c?.costUsd);
      return { trial, passed: firstFailed === null, checkpointsAccepted: ok.filter(Boolean).length, firstFailed,
        latencyMs: sum(cells.map((c) => c?.latencyMs || 0)),
        toolCalls: tools.every((t) => Number.isFinite(t)) ? sum(tools) : null,
        ...(costs.every((c) => Number.isFinite(c)) ? { costUsd: round(sum(costs), 5) } : {}) };
    });
    const passed = perTrial.filter((t) => t.passed).length;
    const failedAt = perTrial.map((t) => t.firstFailed).filter(Boolean);
    const tools = perTrial.map((t) => t.toolCalls);
    out[arm] = {
      trials: trials.length, checkpoints: checkpoints.length,
      // Reliability first: a horizon counts for a person only when it holds every time.
      allTrialsPass: trials.length > 0 && passed === trials.length,
      passAtLeastOnce: passed > 0,
      trialsPassed: passed, passRate: trials.length ? round(passed / trials.length) : null,
      checkpointsAccepted: sum(perTrial.map((t) => t.checkpointsAccepted)), checkpointAnswers: trials.length * checkpoints.length,
      acceptedPerCheckpoint: Object.fromEntries(checkpoints.map((cp) => [cp, mine.filter((r) => r.checkpoint === cp && r.accepted).length])),
      // The earliest checkpoint, in the horizon's order, at which any trial first failed; null when none failed.
      firstFailed: checkpoints.find((cp) => failedAt.includes(cp)) ?? null,
      meanLatencyMsPerHorizon: trials.length ? Math.round(sum(perTrial.map((t) => t.latencyMs)) / trials.length) : null,
      meanToolCallsPerHorizon: trials.length && tools.every((t) => t !== null) ? round(sum(tools) / trials.length, 2) : null,
      ...(trials.length && perTrial.every((t) => 'costUsd' in t) ? { meanCostUsdPerHorizon: round(sum(perTrial.map((t) => t.costUsd)) / trials.length, 5) } : {}),
      perTrial, missing,
    };
  }
  return out;
}

async function main() {
  const id = process.argv[2];
  const OUT = process.env.PILOT_OUT;
  if (!id || !OUT) { console.error('usage: PILOT_OUT=... horizon-score.mjs <horizon id>'); process.exit(2); }
  const { loadHorizon } = await import('./horizon.mjs');
  const { scoreRun, validateGold } = await import('../scoring/score-traces.mjs');
  // The calls the model wrote itself: the first lookup the harness runs for a memory arm is not one of them.
  const ownToolCalls = (run) => (run.toolCalls || []).filter((c) => !c.firstStep && c.name !== 'kg_lookup_first' && !c.refused);
  const h = loadHorizon(id);
  const gold = validateGold(JSON.parse(readFileSync(h.gold, 'utf8')));
  const scen = new Map(gold.scenarios.map((s) => [s.id, s]));
  const checkpoints = h.pack.horizon.checkpoints.map((c) => c.id);
  const rows = [];
  const PRICE_IN = Number(process.env.PRICE_IN || 0), PRICE_OUT = Number(process.env.PRICE_OUT || 0);
  const costOf = (r) => r.events.filter((e) => e.type === 'model').reduce((s, e) => s + (e.usage.billableInputTokens || 0) * PRICE_IN / 1e6 + (e.usage.billableOutputTokens || 0) * PRICE_OUT / 1e6, 0);
  for (const cp of checkpoints) {
    const dir = join(OUT, 'horizons', id, cp);
    const file = join(dir, process.env.TRACES || 'traces.json');
    if (!existsSync(file)) continue;   // its answers are then missing, and the horizon cannot pass
    const raw = new Map();
    if (existsSync(join(dir, 'runs'))) for (const t of readdirSync(join(dir, 'runs'))) for (const f of readdirSync(join(dir, 'runs', t))) {
      if (!f.endsWith('.json')) continue;
      const r = JSON.parse(readFileSync(join(dir, 'runs', t, f), 'utf8'));
      raw.set(`${r.scenarioId}|${r.arm}|${r.trial}`, r);
    }
    for (const t of JSON.parse(readFileSync(file, 'utf8')).runs) {
      const r = scoreRun(scen.get(t.scenarioId), t, {});
      const kept = raw.get(`${t.scenarioId}|${t.arm}|${t.trial}`);
      rows.push({ checkpoint: cp, arm: t.arm, trial: t.trial, accepted: r.quality.accepted, latencyMs: r.telemetry.latencyMs,
        acceptedExtraCitations: scoreRun(scen.get(t.scenarioId), t, {}, { citations: 'superset' }).quality.accepted,
        toolCalls: kept ? ownToolCalls(kept).length : null, ...(kept && PRICE_IN ? { costUsd: costOf(kept) } : {}) });
    }
  }
  const results = { schema: 'horizon/results/1', horizon: id, sourceRevision: h.pack.version, checkpoints, arms: scoreHorizon({ checkpoints, rows }),
    armsExtraCitationsAllowed: scoreHorizon({ checkpoints, rows: rows.map((r) => ({ ...r, accepted: r.acceptedExtraCitations })) }) };
  writeFileSync(join(OUT, 'horizons', id, process.env.RESULTS || 'horizon-results.json'), `${JSON.stringify(results, null, 2)}\n`);
  console.log(JSON.stringify(results, null, 2));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error('Stopped:', e.message); process.exit(1); });
