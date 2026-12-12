import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, tmp, json } from '../scripts/support.mjs';

/** A stand-in for the model service on 127.0.0.1: no model is called by the tests. `reply(body, n)` answers the n-th request. */
async function withStub(reply, run) {
  const seen = [];
  const server = createServer((req, res) => {
    let text = '';
    req.on('data', (c) => { text += c; });
    req.on('end', () => { seen.push({ url: req.url, headers: req.headers, body: JSON.parse(text) }); res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(reply(seen[seen.length - 1].body, seen.length))); });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try { return await run(`http://127.0.0.1:${server.address().port}`, seen); } finally { server.close(); }
}
const runner = (env) => new Promise((resolve) => {
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(PILOT_|WL_|GEMINI_|OPENAI_|OLLAMA_)/.test(k)));
  execFile('node', ['harness/run.mjs', '--trials', '1', '--trial', '1', '--only', cp.id], { cwd: ROOT, env: { ...clean, ...env } }, (error, stdout, stderr) => resolve({ status: error ? error.code : 0, stdout, stderr }));
});
const id = 'deal-over-a-quarter-v3', cp = json(`scenarios/horizons/${id}.json`).horizon.checkpoints[0];
const world = (out) => ({ PILOT_OUT: out, PILOT_PACK: `scenarios/horizons/${id}.json`, PILOT_GOLD: `gold/horizons/${id}.json`, PILOT_AS_OF: cp.at, PILOT_ARMS: 'no_kg', PILOT_NO_GRAPH: '1', PILOT_ITERATION: '18' });
const ANSWER = 'Deal D2101 is in stage Discovery [crm:d2101].';

test('the keyword arm runs with a model key alone (Gemini path, against a local stand-in)', async () => {
  const out = tmp('runner');
  try {
    await withStub((body, n) => ({ modelVersion: 'stub-1', usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 10 },
      candidates: [{ content: { parts: n === 2 ? [{ functionCall: { name: 'search_sources', args: { query: 'deal D2101 stage' } } }] : [{ text: n === 1 ? 'ready' : ANSWER }] } }] }),
    async (url, seen) => {
      const r = await runner({ ...world(out), PILOT_MODEL: 'gemini-stub', GEMINI_API: url, GEMINI_API_KEY: 'not-a-real-key' });
      assert.equal(r.status, 0, r.stderr);
      const run = JSON.parse(readFileSync(join(out, 'runs', '1', `${cp.id}__no_kg.json`), 'utf8'));
      assert.equal(run.answer, ANSWER);
      assert.deepEqual(run.toolCalls.map((c) => c.name), ['search_sources']);
      assert.ok(run.evidenceIds.includes('crm:d2101'), 'the ledger holds what the tool returned');
      assert.equal(run.events.filter((e) => e.type === 'model').length, 2);
      assert.equal(seen[1].headers['x-goog-api-key'], 'not-a-real-key');
      assert.match(seen[1].url, /\/models\/gemini-stub:generateContent$/);
      assert.match(seen[1].body.systemInstruction.parts[0].text, /Current time: 2026-09-04 15:00 UTC/);
      assert.deepEqual(seen[1].body.tools[0].functionDeclarations.map((t) => t.name), ['search_sources', 'get_source', 'record_decision']);
      assert.equal(seen[1].body.generationConfig.seed, 1);
      const manifest = JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8'));
      assert.equal(manifest.modelDigest, 'gemini:stub-1');
      assert.ok(manifest.finishedAt);
    });
  } finally { rmSync(out, { recursive: true, force: true }); }
});

test('the same run through a Chat Completions service (against a local stand-in)', async () => {
  const out = tmp('runner');
  try {
    await withStub((body, n) => ({ model: 'stub-2', usage: { prompt_tokens: 100, completion_tokens: 10 },
      choices: [{ message: n === 2 ? { content: null, tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'get_source', arguments: '{"id":"crm:d2101"}' } }] } : { content: n === 1 ? 'ready' : ANSWER } }] }),
    async (url, seen) => {
      const r = await runner({ ...world(out), PILOT_MODEL: 'openai:some-model', OPENAI_BASE_URL: url, OPENAI_API_KEY: 'not-a-real-key' });
      assert.equal(r.status, 0, r.stderr);
      const run = JSON.parse(readFileSync(join(out, 'runs', '1', `${cp.id}__no_kg.json`), 'utf8'));
      assert.equal(run.answer, ANSWER);
      assert.deepEqual(run.evidenceIds, ['crm:d2101']);
      assert.equal(seen[1].url, '/chat/completions');
      assert.equal(seen[1].headers.authorization, 'Bearer not-a-real-key');
      assert.equal(seen[1].body.model, 'some-model');
      const last = seen[2].body.messages;
      assert.deepEqual(last.slice(-2).map((m) => m.role), ['assistant', 'tool']);
      assert.equal(last.at(-1).tool_call_id, 'call_1');
    });
  } finally { rmSync(out, { recursive: true, force: true }); }
});

test('a memory arm refuses to start without its graph', async () => {
  const out = tmp('runner');
  try {
    const r = await runner({ ...world(out), PILOT_ARMS: 'kg_lookup_pruned', PILOT_NO_GRAPH: '', PILOT_MODEL: 'gemini-stub', GEMINI_API: 'http://127.0.0.1:9' });
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /Graph not ready/);
  } finally { rmSync(out, { recursive: true, force: true }); }
});
