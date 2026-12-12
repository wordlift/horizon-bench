#!/usr/bin/env node
/**
 * The horizon driver. A horizon is one person's goal followed over several
 * weeks: an ordered list of checkpoints. Each checkpoint is a fresh conversation on a fresh graph, on the world as
 * it was at that time: graph setup, run.mjs for that checkpoint's scenario, teardown.
 *
 *   PILOT_OUT=/path/outside/git node harness/horizon.mjs <horizon id> [--trials 3] [--dry-run]
 *   … horizon.mjs <horizon id> --step queue     # blind.mjs queue, per checkpoint
 *   … horizon.mjs <horizon id> --step packet    # one blind packet for the horizon: packet/guide.json + packet/queue.json
 *   … horizon.mjs <horizon id> --step split     # packet/<ANNOTATIONS> back into each checkpoint's annotation folder
 *   … horizon.mjs <horizon id> --step traces    # blind.mjs traces, per checkpoint (ANNOTATIONS and TRACES as blind.mjs)
 *
 * Per checkpoint it sets PILOT_PACK, PILOT_GOLD, PILOT_AS_OF and PILOT_OUT=<PILOT_OUT>/horizons/<id>/<checkpoint>.
 * PILOT_ARMS defaults to the two arms compared (no_kg,kg_lookup_norules) and PILOT_ITERATION to 16; the model and
 * its key come from the environment, as for run.mjs. --dry-run prints the plan and runs nothing.
 *
 * Two kinds of horizon:
 *   - without carry-forward (the first horizons): every checkpoint starts from the true world, the same for every trial and arm. One setup per
 *     checkpoint; run.mjs runs all trials and arms on it.
 *   - with carry-forward (`horizon.carryForward` in the fixture): what the assistant did at a checkpoint is part of the world
 *     of the later checkpoints of the same trial and arm (horizon-world.mjs). So the run goes trial by trial, arm by
 *     arm, checkpoint by checkpoint, each on its own world file; the keyword arm needs no graph. A killed run starts
 *     again where it stopped: an answer already written is never run again, and a world is always rebuilt from the
 *     answers of its own trial and arm.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { sliceAt, admittedIn } from './time-slice.mjs';
import { worldFor } from './horizon-world.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
export const horizonFile = (id) => join(HERE, '..', 'scenarios', 'horizons', `${id}.json`);
export function loadHorizon(id) {
  if (!/^[a-z][a-z0-9-]+$/.test(String(id))) throw new Error('horizon id: lower-case letters, digits and dashes');
  const file = horizonFile(id);
  const pack = json(file);
  if (pack.horizon?.id !== id) throw new Error(`${file} is not the horizon ${id}`);
  return { id, file, gold: resolve(dirname(file), pack.horizon.gold), pack };
}

const STEPS = {
  run: (cp, trials) => [['graph-wograph.mjs', 'setup'], ['run.mjs', '--trials', String(trials), '--only', cp.id], ['graph-wograph.mjs', 'teardown']],
  queue: () => [['blind.mjs', 'queue']],
  traces: () => [['blind.mjs', 'traces']],
};
const armsOf = (env) => (env.PILOT_ARMS || 'no_kg,kg_lookup_norules').split(',');
const node = (script, ...args) => ['node', join(HERE, script), ...args];

/** What would run, checkpoint by checkpoint: pure, so the dry run and the tests read the same plan. */
export function plan(horizon, { out, trials = 3, step = 'run', env = process.env } = {}) {
  if (!STEPS[step]) throw new Error('step: run | queue | packet | split | traces');
  const { id, file, gold, pack } = horizon;
  return pack.horizon.checkpoints.map((cp, i) => {
    const world = sliceAt(pack, cp.at);
    return {
      checkpoint: cp.id, order: i + 1, week: cp.week, at: cp.at,
      recordsVisible: world.records.length, recordsTotal: pack.records.length,
      admittedFactsVisible: admittedIn(pack.admission, world).length, admittedFactsTotal: pack.admission.length,
      env: { PILOT_PACK: file, PILOT_GOLD: gold, PILOT_AS_OF: cp.at, PILOT_OUT: join(out, 'horizons', id, cp.id),
        PILOT_ARMS: armsOf(env).join(','), PILOT_ITERATION: env.PILOT_ITERATION || '16' },
      commands: STEPS[step](cp, trials).map(([script, ...args]) => node(script, ...args)),
    };
  });
}

// ── Carry-forward: one trial, one arm, one checkpoint at a time ──────────────────────────────────────────────────

/** Only the keyword arm answers without the graph. */
export const usesGraph = (arm) => arm !== 'no_kg';

/** Every answer of a carry-forward run, in the order it is run: trial, then arm, then checkpoint. */
export function carryJobs(horizon, { out, trials = 3, env = process.env } = {}) {
  const { id, gold, pack } = horizon, root = join(out, 'horizons', id);
  const jobs = [];
  for (let trial = 1; trial <= trials; trial++) for (const arm of armsOf(env)) pack.horizon.checkpoints.forEach((cp, index) => {
    const dir = join(root, cp.id), worldFile = join(root, 'worlds', `trial-${trial}__${arm}__${cp.id}.json`);
    const run = node('run.mjs', '--trials', String(trials), '--trial', String(trial), '--only', cp.id);
    jobs.push({ trial, arm, checkpoint: cp, index, dir, worldFile, runFile: join(dir, 'runs', String(trial), `${cp.id}__${arm}.json`),
      env: { PILOT_PACK: worldFile, PILOT_GOLD: gold, PILOT_AS_OF: cp.at, PILOT_OUT: dir, PILOT_ARMS: arm, PILOT_ITERATION: env.PILOT_ITERATION || String(pack.horizon.iteration || 17),
        ...(usesGraph(arm) ? {} : { PILOT_NO_GRAPH: '1' }) },
      // The sandbox has one dataset, and setup adds to a dataset it finds: so it is removed before and after.
      commands: usesGraph(arm) ? [node('graph-wograph.mjs', 'teardown'), node('graph-wograph.mjs', 'setup'), run, node('graph-wograph.mjs', 'teardown')] : [run] });
  });
  return jobs;
}

const spawnIt = (cmd, env) => spawnSync(cmd[0], cmd.slice(1), { stdio: 'inherit', env: { ...process.env, ...env } }).status;

/**
 * Runs what is left of a carry-forward horizon. `exec(cmd, env)` returns the exit status (a test passes its own).
 * The history of a checkpoint is read from the answer files of the same trial and arm, never from memory, so a
 * restart after a kill builds the same worlds.
 *
 * PILOT_COST_CAP_USD, with PRICE_IN and PRICE_OUT (USD per 1M tokens): before each answer the model
 * cost of the answers already written for this horizon is added up, and the run stops once it has reached the cap.
 */
export function spentUsd(jobs, env = process.env) {
  const pin = Number(env.PRICE_IN || 0), pout = Number(env.PRICE_OUT || 0);
  return jobs.filter((j) => existsSync(j.runFile)).flatMap((j) => json(j.runFile).events || []).filter((e) => e.type === 'model')
    .reduce((sum, e) => sum + ((e.usage?.billableInputTokens || 0) * pin + (e.usage?.billableOutputTokens || 0) * pout) / 1e6, 0);
}

export async function runCarry(horizon, { out, trials = 3, env = process.env, exec = spawnIt, log = console.log } = {}) {
  const jobs = carryJobs(horizon, { out, trials, env });
  const cap = Number(env.PILOT_COST_CAP_USD || 0);
  if (cap && !(Number(env.PRICE_IN) > 0 && Number(env.PRICE_OUT) > 0)) throw new Error('PILOT_COST_CAP_USD needs PRICE_IN and PRICE_OUT (USD per 1M tokens)');
  let ran = 0;
  for (const job of jobs) {
    if (existsSync(job.runFile)) continue;   // answered before the restart
    if (cap && spentUsd(jobs, env) >= cap) throw new Error(`Stopped before trial ${job.trial}, ${job.arm}, ${job.checkpoint.id}: the answers so far cost USD ${spentUsd(jobs, env).toFixed(2)}, the cap is USD ${cap}.`);
    const history = jobs.filter((j) => j.trial === job.trial && j.arm === job.arm && j.index < job.index)
      .map((j) => ({ checkpoint: j.checkpoint, run: json(j.runFile) }));
    const world = worldFor(horizon.pack, history, { trial: job.trial, arm: job.arm, checkpoint: job.checkpoint });
    mkdirSync(dirname(job.worldFile), { recursive: true });
    mkdirSync(job.dir, { recursive: true });
    writeFileSync(job.worldFile, `${JSON.stringify(world)}\n`);
    log(`\n== trial ${job.trial} ${job.arm} ${job.checkpoint.id} (${job.checkpoint.at}): ${sliceAt(world, job.checkpoint.at).records.length} records, ${history.length * 2} of them from this trial's conversation`);
    let failed = null;
    for (const cmd of job.commands) {
      if (failed && !cmd.includes('teardown')) continue;   // whatever happens, the graph of this world is removed
      if ((await exec(cmd, job.env)) !== 0 && !failed) failed = cmd.slice(1).join(' ');
    }
    if (!failed && !existsSync(job.runFile)) failed = `no answer written at ${job.runFile}`;
    if (failed) throw new Error(`Stopped at trial ${job.trial}, ${job.arm}, ${job.checkpoint.id}: ${failed}. Run the same command again to go on from here.`);
    ran++;
  }
  return { answers: jobs.length, ran, skipped: jobs.length - ran };
}

// ── The blind packet of a horizon ───────────────────────────────────────────────────────────────────────────────

const packetDir = (horizon, out) => join(out, 'horizons', horizon.id, 'packet');
const checkpointDir = (horizon, out, cp) => join(out, 'horizons', horizon.id, cp.id);

/**
 * One guide and one queue for the whole horizon, for an annotator who never sees the arm or the trial: the shared
 * rules and conventions (annotation-guide.json), then the horizon's own, then the items of every checkpoint's queue
 * (blind.mjs queue), sorted by item id so their order says nothing.
 */
export function buildPacket(horizon, out) {
  const shared = json(join(HERE, 'annotation-guide.json')), own = horizon.pack.horizon.guide;
  const queue = horizon.pack.horizon.checkpoints.flatMap((cp) => json(join(checkpointDir(horizon, out, cp), 'annotation', 'queue.json')));
  if (new Set(queue.map((q) => q.item)).size !== queue.length) throw new Error('two items share an id: build the queues again');
  queue.sort((a, b) => a.item.localeCompare(b.item));
  const guide = { schema: shared.schema, purpose: shared.purpose, rules: shared.rules, conventions: [...shared.conventions, ...(own.conventions || [])], actions: own.actions, facets: own.facets };
  mkdirSync(packetDir(horizon, out), { recursive: true });
  writeFileSync(join(packetDir(horizon, out), 'guide.json'), `${JSON.stringify(guide, null, 2)}\n`);
  writeFileSync(join(packetDir(horizon, out), 'queue.json'), `${JSON.stringify(queue, null, 2)}\n`);
  return { items: queue.length, dir: packetDir(horizon, out) };
}

/** An annotator's file for the whole packet, cut back into one file per checkpoint, where blind.mjs traces reads it. */
export function splitAnnotations(horizon, out, name = 'annotations.json') {
  const all = json(join(packetDir(horizon, out), name)), used = new Set();
  for (const cp of horizon.pack.horizon.checkpoints) {
    const dir = join(checkpointDir(horizon, out, cp), 'annotation'), items = Object.keys(json(join(dir, 'key.json')));
    const missing = items.filter((i) => !all[i]);
    if (missing.length) throw new Error(`${name}: ${missing.length} items of ${cp.id} are not annotated (${missing.slice(0, 3).join(', ')}…)`);
    writeFileSync(join(dir, name), `${JSON.stringify(Object.fromEntries(items.map((i) => [i, all[i]])), null, 2)}\n`);
    items.forEach((i) => used.add(i));
  }
  const extra = Object.keys(all).filter((i) => !used.has(i));
  if (extra.length) throw new Error(`${name}: ${extra.length} items belong to no checkpoint (${extra.slice(0, 3).join(', ')}…)`);
  return { items: used.size, checkpoints: horizon.pack.horizon.checkpoints.length };
}

async function main() {
  const args = process.argv.slice(2);
  const id = args.find((a) => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--trials' && args[args.indexOf(a) - 1] !== '--step');
  const dry = args.includes('--dry-run');
  const trials = Number(args[args.indexOf('--trials') + 1]) || 3;
  const step = args.includes('--step') ? args[args.indexOf('--step') + 1] : 'run';
  if (!id) { console.error('usage: horizon.mjs <horizon id> [--trials 3] [--step run|queue|packet|split|traces] [--dry-run]'); process.exit(2); }
  const out = process.env.PILOT_OUT;
  if (!out && !dry) { console.error('Set PILOT_OUT to a directory outside the repository.'); process.exit(2); }
  const horizon = loadHorizon(id);
  if (step === 'packet') { const p = buildPacket(horizon, out); console.log(`${p.items} items in ${p.dir}`); return; }
  if (step === 'split') { const s = splitAnnotations(horizon, out, process.env.ANNOTATIONS || 'annotations.json'); console.log(`${s.items} items into ${s.checkpoints} checkpoints`); return; }
  const carry = horizon.pack.horizon.carryForward === true && step === 'run';
  const steps = plan(horizon, { out: out || '$PILOT_OUT', trials, step });
  if (dry) {
    console.log(`horizon ${id}: ${steps.length} checkpoints, ${trials} trials, step ${step} (dry run, nothing is run)`);
    const jobs = carry ? carryJobs(horizon, { out: out || '$PILOT_OUT', trials }) : [];
    if (carry) {
      console.log(`mistakes carry forward: one world per trial, arm and checkpoint. ${jobs.length} answers, ${jobs.filter((j) => usesGraph(j.arm)).length} sandbox setups (the keyword arm needs none).`);
      console.log('each checkpoint also sees two conversation records per earlier checkpoint of its own trial and arm; a record that must be earned may be absent.');
    }
    for (const s of steps) {
      console.log(`\n${s.order}. ${s.checkpoint}  week ${s.week}  ${s.at}`);
      console.log(`   records visible: ${s.recordsVisible} of ${s.recordsTotal}; admitted facts visible: ${s.admittedFactsVisible} of ${s.admittedFactsTotal}`);
      if (carry) continue;
      console.log(`   env ${Object.entries(s.env).map(([k, v]) => `${k}=${v}`).join(' ')}`);
      for (const c of s.commands) console.log(`   ${c.join(' ')}`);
    }
    for (const j of [jobs.find((x) => usesGraph(x.arm)), jobs.find((x) => !usesGraph(x.arm))].filter(Boolean)) {
      console.log(`\nfor each trial and checkpoint, arm ${j.arm} (here trial ${j.trial}, ${j.checkpoint.id}):`);
      console.log(`   env ${Object.entries(j.env).map(([k, v]) => `${k}=${v}`).join(' ')}`);
      for (const c of j.commands) console.log(`   ${c.join(' ')}`);
    }
    return;
  }
  if (carry) { const r = await runCarry(horizon, { out, trials }); console.log(`\n${r.ran} answers run, ${r.skipped} already there, ${r.answers} in all`); return; }
  for (const s of steps) {
    console.log(`\n== ${s.checkpoint} (${s.at}): ${s.recordsVisible} records, ${s.admittedFactsVisible} admitted facts`);
    const exec = (cmd) => spawnSync(cmd[0], cmd.slice(1), { stdio: 'inherit', env: { ...process.env, ...s.env } }).status;
    let failed = null;
    for (const cmd of s.commands) {
      // The sandbox dataset is shared (one fixed slug): whatever happens in a checkpoint, its graph is removed.
      if (failed && !cmd.includes('teardown')) continue;
      if (exec(cmd) !== 0 && !failed) failed = cmd.slice(1).join(' ');
    }
    if (failed) { console.error(`Stopped at ${s.checkpoint}: ${failed}`); process.exit(1); }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e.message); process.exit(1); });
