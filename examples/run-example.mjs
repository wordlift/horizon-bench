#!/usr/bin/env node
/**
 * The whole pipeline on a tiny example, offline: no model, no graph, no network.
 *
 *   node examples/run-example.mjs [output directory]
 *
 * The answers (answers.json) and the two readings (annotations-A.json, annotations-B.json) were written by hand for
 * this example. They are not model outputs. Everything else is the code the published runs used:
 *
 *   1. the driver builds the world of each checkpoint from the earlier answers of the same trial and arm
 *      (carry-forward); here the "model" is a function that copies the example answer into the run file
 *   2. blind queue per checkpoint, one packet for the horizon
 *   3. each reading is split back per checkpoint and joined with the runs into traces
 *   4. the scorer gives the horizon results per reading; the agreement report compares the two readings
 */
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { loadHorizon, runCarry } from '../harness/horizon.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
const example = json(join(HERE, 'answers.json'));
const ARMS = Object.keys(example.answers);

export async function runExample(out, log = console.log) {
  const horizon = loadHorizon(example.horizon), id = horizon.id;
  const env = { PILOT_ARMS: ARMS.join(',') };

  // 1. In place of the model: write the example answer where run.mjs would write the model's.
  const exec = (cmd, jobEnv) => {
    if (!cmd.some((x) => x.endsWith('run.mjs'))) return 0;   // graph setup and teardown: nothing to do offline
    const scenarioId = cmd[cmd.indexOf('--only') + 1], arm = jobEnv.PILOT_ARMS, cp = scenarioId.slice(id.length + 1);
    const a = example.answers[arm][cp];
    const run = { scenarioId, arm, trial: example.trial, seed: example.trial, model: 'none (hand-written example)', simulated: true,
      wallMs: 1000, answer: a.answer, evidenceIds: a.evidenceIds, events: [],
      toolCalls: a.tools.map((name) => ({ name, args: {}, ms: 0 })),
      transcript: (a.toolResults || []).map((t) => ({ role: 'tool', tool_name: t.tool, content: JSON.stringify({ status: t.status, stored: false }) })) };
    mkdirSync(join(jobEnv.PILOT_OUT, 'runs', String(example.trial)), { recursive: true });
    writeFileSync(join(jobEnv.PILOT_OUT, 'runs', String(example.trial), `${scenarioId}__${arm}.json`), JSON.stringify(run, null, 2));
    return 0;
  };
  const ran = await runCarry(horizon, { out, trials: 1, env, exec, log: () => {} });
  log(`1. ${ran.answers} example answers placed, each on the world its own trial and arm built`);

  const node = (script, args, extra = {}) => {
    const r = spawnSync('node', [join(HERE, '..', 'harness', script), ...args], { env: { ...process.env, PILOT_OUT: out, ...env, ...extra }, encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`${script} ${args.join(' ')}: ${r.stderr || r.stdout}`);
    return r.stdout;
  };
  // 2. Blind queue and packet: what an annotator gets.
  node('horizon.mjs', [id, '--step', 'queue']);
  node('horizon.mjs', [id, '--step', 'packet']);
  const packet = join(out, 'horizons', id, 'packet');
  log(`2. blind packet: ${json(join(packet, 'queue.json')).length} items in ${packet} (guide.json, queue.json)`);

  // 3. The two readings. The example files are keyed by checkpoint and arm; the key of each checkpoint turns them
  //    into what an annotator would hand back: one entry per blind item.
  const results = {};
  for (const who of ['A', 'B']) {
    const { annotator, readings } = json(join(HERE, `annotations-${who}.json`));
    const byItem = {};
    for (const cp of horizon.pack.horizon.checkpoints) {
      const key = json(join(out, 'horizons', id, cp.id, 'annotation', 'key.json'));
      for (const [item, k] of Object.entries(key)) byItem[item] = { ...readings[`${cp.id.slice(id.length + 1)}|${k.arm}`], annotator };
    }
    writeFileSync(join(packet, `annotations-${who}.json`), JSON.stringify(byItem, null, 2));
    const names = { ANNOTATIONS: `annotations-${who}.json`, TRACES: `traces-${who}.json`, RESULTS: `results-${who}.json` };
    node('horizon.mjs', [id, '--step', 'split'], names);
    node('horizon.mjs', [id, '--step', 'traces'], names);
    node('horizon-score.mjs', [id], names);
    results[who] = json(join(out, 'horizons', id, `results-${who}.json`));
  }
  // 4. Agreement between the two readings.
  node('horizon-agreement.mjs', [id, 'traces-A.json', 'traces-B.json']);
  const agreement = json(join(out, 'horizons', id, 'agreement.json'));
  return { out, results, agreement };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const out = process.argv[2] || mkdtempSync(join(tmpdir(), 'horizon-example-'));
  const { results, agreement } = await runExample(out);
  console.log('3. accepted checkpoints of 6, strict / extra citations allowed, and the first checkpoint failed (strict):');
  for (const who of ['A', 'B']) for (const arm of ARMS) {
    const s = results[who].arms[arm], x = results[who].armsExtraCitationsAllowed[arm];
    console.log(`   reader ${who}  ${arm.padEnd(17)} ${s.checkpointsAccepted} / ${x.checkpointsAccepted}   first failed: ${s.firstFailed ?? 'none'}`);
  }
  console.log(`4. agreement: the two readers reach the same decision on ${agreement.sameDecision} of ${agreement.answers} answers (${agreement.differentDecision} differ; agreement.json says where)`);
  console.log(`\nEverything is in ${out}. These figures describe hand-written example answers, not any model.`);
}
