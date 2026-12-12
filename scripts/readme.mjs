#!/usr/bin/env node
/**
 * The figures of the README come from the result summaries in history/results, not from a hand.
 *
 *   node scripts/readme.mjs --check    # exit 1 when the title or a generated block of README.md differs
 *   node scripts/readme.mjs --write    # rewrite the title and the generated blocks
 *
 * A generated block sits between <!-- generated:NAME --> and <!-- /generated:NAME -->. The title comes from
 * benchmark.json, the one place where the benchmark is named.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const json = (path) => JSON.parse(readFileSync(join(ROOT, path), 'utf8'));
const ARM = { no_kg: 'keyword search', kg_lookup_norules: 'memory, linked records cut at six', kg_lookup_pruned: 'memory, production lookup',
  kg_lookup_fixes: 'memory, production lookup + flag + review tool' };
const ORDER = Object.keys(ARM);
const SCENARIO = { deal: 'deal', research: 'research' };
export const RUNS = [
  { dir: 'h16-gemini', iteration: '16', model: 'gemini-3.8-flash' },
  { dir: 'h17-gemini', iteration: '17', model: 'gemini-3.8-flash' },
  { dir: 'h17b-gemini', iteration: '17b', model: 'gemini-3.8-flash' },
  { dir: 'h18-gemini', iteration: '18', model: 'gemini-3.8-flash' },
  { dir: 'h18b-gemini-lite', iteration: '18b', model: 'gemini-3.5-flash-lite' },
];
const read = (dir, name) => { try { return json(`history/results/${dir}/${name}`); } catch { return null; } };

/** One row per run, scenario and arm, straight from the summaries. */
export function rows(runs = RUNS) {
  const out = [];
  for (const run of runs) for (const scenario of Object.keys(SCENARIO)) {
    const a = read(run.dir, `${scenario}-results-A.json`), b = read(run.dir, `${scenario}-results-B.json`);
    if (!a || !b) continue;
    for (const arm of ORDER.filter((x) => a.arms[x])) {
      const A = a.arms[arm], B = b.arms[arm], XA = a.armsExtraCitationsAllowed?.[arm], XB = b.armsExtraCitationsAllowed?.[arm];
      out.push({ ...run, scenario, arm, answers: A.checkpointAnswers, trials: A.trials, strictA: A.checkpointsAccepted, strictB: B.checkpointsAccepted,
        extraA: XA?.checkpointsAccepted ?? null, extraB: XB?.checkpointsAccepted ?? null,
        passedA: A.trialsPassed, passedB: B.trialsPassed, passedExtraA: XA?.trialsPassed ?? null, passedExtraB: XB?.trialsPassed ?? null,
        toolCalls: A.meanToolCallsPerHorizon, costUsd: A.meanCostUsdPerHorizon ?? null });
    }
  }
  return out;
}
const pair = (x, y) => (x === null || y === null ? 'not scored' : x === y ? String(x) : `${x} / ${y}`);
const table = (head, lines) => [`| ${head.join(' | ')} |`, `|${head.map(() => ' --- ').join('|')}|`, ...lines.map((l) => `| ${l.join(' | ')} |`)].join('\n');
const HEAD = ['Scenario', 'Arm', 'Answers', 'Accepted, strict', 'Accepted, extra citations allowed', 'Horizons passed, strict', 'Horizons passed, extra citations allowed', 'Tool calls per horizon', 'Model cost per horizon, USD'];
const line = (r) => [r.scenario, ARM[r.arm], r.answers, pair(r.strictA, r.strictB), pair(r.extraA, r.extraB), `${pair(r.passedA, r.passedB)} of ${r.trials}`,
  r.passedExtraA === null ? 'not scored' : `${pair(r.passedExtraA, r.passedExtraB)} of ${r.trials}`, r.toolCalls, r.costUsd === null ? 'not recorded' : r.costUsd.toFixed(3)];

export function blocks() {
  const all = rows();
  const of = (iteration) => all.filter((r) => r.iteration === iteration);
  const run = (iteration) => RUNS.find((r) => r.iteration === iteration);
  const cost = (iteration) => of(iteration).reduce((s, r) => s + r.costUsd * r.trials, 0).toFixed(2);
  const answers = (iteration) => of(iteration).reduce((s, r) => s + r.answers, 0);
  const agreement = RUNS.flatMap((r) => Object.keys(SCENARIO).map((s) => ({ r, s, a: read(r.dir, `${s}-agreement.json`) }))).filter((x) => x.a)
    .map(({ r, s, a }) => [r.iteration, r.model, s, a.answers, a.sameDecision, `${(100 * a.sameDecision / a.answers).toFixed(1)}%`, a.sameDecision / a.answers >= 0.9 ? 'yes' : 'no: no claim from the strict figures']);
  const below = (iteration) => agreement.filter((x) => x[0] === iteration && x[6] !== 'yes')
    .map((x) => `\n\nThe two readers agree on ${x[4]} of ${x[3]} ${x[2]} answers of this run (${x[5]}), below 90%: no claim is made from its strict ${x[2]} figures.`).join('');
  const two = (iteration) => `**\`${run(iteration).model}\`** (iteration ${iteration}, ${answers(iteration)} answers, model cost of the run USD ${cost(iteration)})\n\n${table(HEAD, of(iteration).map(line))}${below(iteration)}`;
  return {
    'two-models': `${two('18')}\n\n${two('18b')}`,
    earlier: table(['Iteration', ...HEAD], ['16', '17', '17b'].flatMap(of).map((r) => [r.iteration, ...line(r)])),
    agreement: table(['Iteration', 'Model', 'Scenario', 'Answers', 'Same decision by both readers', 'Agreement', 'At or above 90%'], agreement),
  };
}

export function render(readme) {
  const { name, subtitle } = json('benchmark.json');
  let out = readme.replace(/^# .*$/m, `# ${name}: ${subtitle}`);
  for (const [key, text] of Object.entries(blocks())) {
    const re = new RegExp(`(<!-- generated:${key} -->)[\\s\\S]*?(<!-- /generated:${key} -->)`);
    if (!re.test(out)) throw new Error(`README.md has no generated block "${key}"`);
    out = out.replace(re, (_, a, b) => `${a}\n${text}\n${b}`);
  }
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const file = join(ROOT, 'README.md'), now = readFileSync(file, 'utf8'), want = render(now);
  if (process.argv.includes('--write')) { writeFileSync(file, want); console.log(now === want ? 'README.md unchanged' : 'README.md updated'); }
  else if (now !== want) { console.error('README.md differs from benchmark.json or history/results: run node scripts/readme.mjs --write'); process.exit(1); }
  else console.log('README.md matches benchmark.json and history/results');
}
