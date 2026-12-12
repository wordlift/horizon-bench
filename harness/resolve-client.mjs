/**
 * Minimal client for WordLift resolve(), the entity resolver the memory arms use in their first step.
 *
 * POST https://api.wordlift.io/accounts/{accountId}/resolve with the sandbox entities sent inline (fictional data
 * only): the answer is one of our entity IRIs per mention, or unresolved.
 * The key is read from the file named by WL_KEY_FILE (mode 600) and never logged.
 * Answers are cached per (question, entity list) in PILOT_OUT/resolve-cache.json, so every trial sees the same
 * resolution. To use another resolver, write a module with the same resolveText() and import it in tools.mjs:
 * see docs/INTERFACE.md.
 */
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';

const API = 'https://api.wordlift.io';
const KEY_FILE = process.env.WL_KEY_FILE || '';
let account = null;

function key() {
  if (!KEY_FILE || !existsSync(KEY_FILE)) throw new Error('resolve(): set WL_KEY_FILE to a file that holds a WordLift key');
  if ((statSync(KEY_FILE).mode & 0o077) !== 0) throw new Error('resolve(): key file must be readable by its owner only (chmod 600)');
  const k = readFileSync(KEY_FILE, 'utf8').trim();
  if (!k) throw new Error('resolve(): key file is empty');
  return k;
}

async function call(path, init = {}) {
  // An explicit user agent: the API's edge refuses some default library agents with 403.
  // WL_RESOLVE_VIA_GATEWAY=1 sends no key: for a setup where a credential gateway adds it on the way out (as the published runs did).
  const auth = process.env.WL_RESOLVE_VIA_GATEWAY === '1' ? {} : { authorization: `Key ${key()}` };
  const res = await fetch(API + path, { ...init, headers: { ...auth, accept: '*/*', 'user-agent': 'horizon-bench/1', ...(init.body ? { 'content-type': 'application/json' } : {}), ...(init.headers || {}) },
    signal: AbortSignal.timeout(60000) });
  const text = await res.text();
  if (!res.ok) throw new Error(`resolve(): ${init.method || 'GET'} ${path.replace(/accounts\/[^/]+/, 'accounts/…')} HTTP ${res.status} ${text.slice(0, 160)}`);
  return JSON.parse(text);
}

export async function resolveText(text, entities, { cacheFile, mentions, candidates = false } = {}) {
  const digest = createHash('sha256').update(JSON.stringify(mentions || candidates ? [text, entities, mentions || null, candidates] : [text, entities])).digest('hex');
  const cache = cacheFile && existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile, 'utf8')) : {};
  if (cache[digest]) return { ...cache[digest], cached: true };
  account ??= (await call('/accounts/me')).accountId;
  if (!account) throw new Error('resolve(): no accountId for this key');
  const t0 = Date.now();
  const out = await call(`/accounts/${encodeURIComponent(account)}/resolve`, { method: 'POST', body: JSON.stringify({ text, ...(mentions ? { mentions } : {}), dataset: { entities }, ...(candidates ? { include: ['candidates'] } : {}) }) });
  const answer = { text, spansGiven: mentions || null, mentions: (out.mentions || []).map((m) => ({ text: m.text, start: m.start, end: m.end, status: m.status,
    entity: m.entity ? { id: m.entity.id, label: m.entity.label, types: m.entity.types } : null, score: m.score ?? null, reason: m.reason ?? null,
    path: m.signals?.path ?? null, candidates: (m.candidates || []).map((c) => c.id ?? c.entity?.id).filter(Boolean) })), engine: out.engine ?? null, ms: Date.now() - t0 };
  if (cacheFile) { cache[digest] = answer; writeFileSync(cacheFile, JSON.stringify(cache, null, 1)); }
  return answer;
}
