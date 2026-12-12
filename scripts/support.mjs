import { spawnSync } from 'node:child_process';
import { readFileSync, mkdtempSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const json = (path) => JSON.parse(readFileSync(join(ROOT, path), 'utf8'));
export const tmp = (name) => mkdtempSync(join(tmpdir(), `horizon-${name}-`));
/** Runs node in the repository with a clean benchmark environment plus `env`. */
export function node(args, env = {}) {
  const base = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(PILOT_|WL_|GEMINI_|OPENAI_|OLLAMA_|PRICE_|ANNOTATIONS$|TRACES$|RESULTS$)/.test(k)));
  return spawnSync('node', args, { cwd: ROOT, env: { ...base, ...env }, encoding: 'utf8' });
}
/** Evaluates a module expression in a child process, because the harness reads its world from the environment at import. */
export function evalIn(env, code) {
  const r = node(['--input-type=module', '-e', code], env);
  if (r.status !== 0) throw new Error(r.stderr || r.stdout);
  return JSON.parse(r.stdout);
}
export const HORIZONS = ['deal-over-a-quarter', 'research-opportunities'].flatMap((id) => [id, `${id}-v2`, `${id}-v3`]);
