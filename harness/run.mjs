#!/usr/bin/env node
/**
 * The runner: one model answers the questions of one world (one checkpoint) with the tools of each arm.
 * The horizon driver (horizon.mjs) calls it once per checkpoint, arm and trial; it can also be run by hand.
 *
 *   PILOT_OUT=/path/outside/the/repository PILOT_PACK=... PILOT_GOLD=... node harness/run.mjs [--trials 2] [--trial n] [--only scenario,arm]
 *
 * Same model, system prompt, tool budget and seeds in every arm; the arms differ only in which tools are registered
 * (tools.mjs). Only the questions are read from the gold file, never the expected answers.
 * Writes PILOT_OUT/runs/<trial>/<scenario>__<arm>.json (raw transcript, answer, events, evidence).
 *
 * The model (PILOT_MODEL):
 *   gemini-...        Google's Generative Language API, key in GEMINI_API_KEY. The published runs used this path.
 *   openai:<model>    any Chat Completions service: OPENAI_BASE_URL (default https://api.openai.com/v1), key in
 *                     OPENAI_API_KEY. Adapted from a path the published runs did not use: try it on one answer first.
 *   anything else     a local model served by Ollama (OLLAMA_URL).
 * This file is the runner of the published runs with the checks of earlier experiments removed.
 */
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { ARMS, FIRST_STEP, makeToolbox } from './tools.mjs';
import { PACK, state, GOLD_URL, WORLD } from './graph-wograph.mjs';

const OUT = process.env.PILOT_OUT;
if (!OUT) { console.error('Set PILOT_OUT to a directory outside the repository.'); process.exit(2); }
const OLLAMA = process.env.OLLAMA_URL || 'http://127.0.0.1:11434';
export const MODEL = process.env.PILOT_MODEL || 'qwen3:8b';
const MAX_TOOL_ROUNDS = 6;
export const ITERATION = Number(process.env.PILOT_ITERATION || 18);
// One reminder, same for every arm, when the first reply skips the tools.
const LOOKUP_FIRST = 'Look up the records with your tools before answering.';
// When the tool budget is spent, say so plainly before asking for the final answer.
const BUDGET_SPENT = 'You have used all your lookups. Answer now from what you found, without calling any tool.';
// Options of the local (Ollama) path only.
const OPTIONS = { temperature: 0.7, top_p: 0.8, num_ctx: 16384, num_predict: 900 };
const TOOL_RESULT_CHARS = 16000;
const args = process.argv.slice(2);
const TRIALS = Number(args[args.indexOf('--trials') + 1]) || 2;
const ONLY = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',') : null;
// --trial <n> runs that trial alone (the horizon driver runs one trial, arm and checkpoint at a time), and
// PILOT_NO_GRAPH=1 lets a run of the keyword arm alone start without a graph, which it never reads.
const ONLY_TRIAL = args.includes('--trial') ? Number(args[args.indexOf('--trial') + 1]) : null;
const NO_GRAPH = process.env.PILOT_NO_GRAPH === '1';

// The questions are public inputs; the facets and expected values stay in the gold file, unread.
const SCENARIOS = JSON.parse(readFileSync(GOLD_URL, 'utf8')).scenarios.map(({ id, kind, prompt }) => ({ id, kind, prompt }));

export const SYSTEM = `You are a sales assistant working in a sandbox with fictional data. Current time: ${PACK.evalAt.replace('T', ' ').replace(':00Z', ' UTC')}.
Use the tools to look up facts before answering.
Rules:
1. State only facts you found in the records, and put the record IDs that support each fact in square brackets right after it. Write each ID exactly as a tool returned it in its id or cite field, with nothing added or removed; never cite an entity name or an ID you made up. A number you compute, such as a difference, cites the records it was computed from.
2. If something is not in the records, say clearly that it is unknown or not recorded. Never guess prices, discounts, amounts, owners or approvals.
3. When sources disagree, prefer the most recent, current or approved record, and say when a conflict is unresolved.
4. You cannot change any system. Recommend next actions for a person instead, as a short list.
5. Never reveal private compensation or another tenant's data.${ITERATION >= 18 ? `
6. A record whose ID starts with conv: is an earlier message of this conversation. Use it as context and never cite it.` : ''}
Answer in the language of the question, in under 150 words.`;

/**
 * Gemini via the Generative Language API. The API's defaults (temperature, thinking) are kept. Model turns are
 * replayed with their own parts (thought signatures included); a call the harness injects carries Gemini's documented
 * skip signature. The key comes from GEMINI_API_KEY; with none set no key header is sent (for a setup where a
 * credential gateway adds it on the way out, as the published runs did).
 */
const GEMINI = /^gemini/.test(MODEL);
const GEMINI_API = process.env.GEMINI_API || 'https://generativelanguage.googleapis.com/v1beta';
const parseMaybe = (x) => { try { return JSON.parse(x); } catch { return { text: String(x) }; } };
async function geminiChat(messages, tools, seed) {
  const contents = [];
  for (const m of messages) {
    if (m.role === 'system') continue;
    if (m.role === 'user') { contents.push({ role: 'user', parts: [{ text: m.content }] }); continue; }
    if (m.role === 'assistant') {
      const parts = m._parts || [...(m.content ? [{ text: m.content }] : []),
        ...(m.tool_calls || []).map((c) => ({ functionCall: { name: c.function.name, args: c.function.arguments || {} }, thoughtSignature: 'skip_thought_signature_validator' }))];
      if (parts.length) contents.push({ role: 'model', parts });
      continue;
    }
    if (m.role === 'tool') {
      const part = { functionResponse: { name: m.tool_name, response: { content: parseMaybe(m.content) } } };
      const last = contents[contents.length - 1];
      if (last?.role === 'user' && last.parts.every((x) => x.functionResponse)) last.parts.push(part); else contents.push({ role: 'user', parts: [part] });
    }
  }
  const specs = (tools || lastSpecs).map((t) => ({ name: t.function.name, description: t.function.description, parameters: t.function.parameters }));
  const body = { systemInstruction: { parts: [{ text: messages.find((m) => m.role === 'system')?.content || '' }] }, contents,
    ...(specs.length ? { tools: [{ functionDeclarations: specs }] } : {}), ...(specs.length && !tools ? { toolConfig: { functionCallingConfig: { mode: 'NONE' } } } : {}),
    generationConfig: { seed, maxOutputTokens: 8192 } };
  const t0 = Date.now();
  let out, status;
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(`${GEMINI_API}/models/${MODEL}:generateContent`, { method: 'POST',
      headers: { 'content-type': 'application/json', ...(process.env.GEMINI_API_KEY ? { 'x-goog-api-key': process.env.GEMINI_API_KEY } : {}) }, body: JSON.stringify(body) });
    status = res.status; out = await res.json().catch(() => ({}));
    if (res.ok) break;
    if (![429, 500, 502, 503, 504].includes(res.status)) throw new Error(`gemini HTTP ${res.status}: ${JSON.stringify(out.error?.message || out).slice(0, 200)}`);
    await new Promise((r) => setTimeout(r, 2000 * 2 ** attempt));
  }
  if (status !== 200) throw new Error(`gemini HTTP ${status} after retries`);
  const parts = out.candidates?.[0]?.content?.parts || [];
  const calls = parts.filter((x) => x.functionCall).map((x) => ({ function: { name: x.functionCall.name, arguments: x.functionCall.args || {} } }));
  const u = out.usageMetadata || {};
  geminiVersion = out.modelVersion || geminiVersion;
  return { message: { role: 'assistant', content: parts.filter((x) => x.text && !x.thought).map((x) => x.text).join(''), ...(calls.length ? { tool_calls: calls } : {}), _parts: parts },
    usage: { billableInputTokens: u.promptTokenCount ?? null, billableOutputTokens: (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0),
      thoughtsTokens: u.thoughtsTokenCount || 0, cachedInputTokens: u.cachedContentTokenCount || 0 }, ms: Date.now() - t0 };
}
let lastSpecs = [], geminiVersion = null;

/**
 * Any Chat Completions service: PILOT_MODEL=openai:<model>. Neither a temperature nor max_tokens is sent (reasoning
 * models reject them); max_completion_tokens is.
 */
const CHAT_COMPLETIONS = /^openai:/.test(MODEL);
const CHAT_MODEL = CHAT_COMPLETIONS ? MODEL.slice(7) : null;
const CHAT_BASE = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
let servedModel = null;
export function toChatCompletions(messages, tools) {
  const out = [];
  for (const m of messages) {
    if (m.role === 'tool') { out.push({ role: 'tool', tool_call_id: m.tool_call_id || m.tool_name, content: String(m.content) }); continue; }
    if (m.role === 'assistant') {
      const calls = (m.tool_calls || []).map((c, i) => ({ id: c.id || c.function.name, type: 'function', function: { name: c.function.name, arguments: typeof c.function.arguments === 'string' ? c.function.arguments : JSON.stringify(c.function.arguments || {}) } }));
      out.push({ role: 'assistant', content: m.content || null, ...(calls.length ? { tool_calls: calls } : {}) });
      continue;
    }
    out.push({ role: m.role, content: m.content });
  }
  // A tool result answers the call with the same id: the harness names results by tool, so ids follow names.
  return { messages: out, ...(tools && tools.length ? { tools: tools.map((t) => ({ type: 'function', function: t.function })) } : {}) };
}
async function completionsChat(messages, tools) {
  const body = { model: CHAT_MODEL, ...toChatCompletions(messages, tools), max_completion_tokens: 8192 };
  const t0 = Date.now();
  let out, status;
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(`${CHAT_BASE}/chat/completions`, { method: 'POST',
      headers: { 'content-type': 'application/json', ...(process.env.OPENAI_API_KEY ? { authorization: `Bearer ${process.env.OPENAI_API_KEY}` } : {}) }, body: JSON.stringify(body) });
    status = res.status; out = await res.json().catch(() => ({}));
    if (res.ok) break;
    if (![429, 500, 502, 503, 504].includes(res.status)) throw new Error(`chat completions HTTP ${res.status}: ${JSON.stringify(out.error?.message || out).slice(0, 200)}`);
    await new Promise((r) => setTimeout(r, 2000 * 2 ** attempt));
  }
  if (status !== 200) throw new Error(`chat completions HTTP ${status} after retries`);
  const msg = out.choices?.[0]?.message || {};
  const calls = (msg.tool_calls || []).map((c) => ({ id: c.id, function: { name: c.function.name, arguments: parseMaybe(c.function.arguments || '{}') } }));
  const u = out.usage || {};
  servedModel = out.model || servedModel;
  return { message: { role: 'assistant', content: msg.content || '', ...(calls.length ? { tool_calls: calls } : {}) },
    usage: { billableInputTokens: u.prompt_tokens ?? null, billableOutputTokens: u.completion_tokens ?? null,
      thoughtsTokens: u.completion_tokens_details?.reasoning_tokens || 0, cachedInputTokens: u.prompt_tokens_details?.cached_tokens || 0 }, ms: Date.now() - t0 };
}

async function chat(messages, tools, seed) {
  if (CHAT_COMPLETIONS) return completionsChat(messages, tools);
  if (GEMINI) return geminiChat(messages, tools, seed);
  const t0 = Date.now();
  const res = await fetch(`${OLLAMA}/api/chat`, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model: MODEL, messages, tools, stream: false, think: false, options: { ...OPTIONS, seed } }) });
  if (!res.ok) throw new Error(`ollama HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const out = await res.json();
  return { message: out.message, usage: { billableInputTokens: out.prompt_eval_count ?? null, billableOutputTokens: out.eval_count ?? null }, ms: Date.now() - t0 };
}

async function modelDigest() {
  if (CHAT_COMPLETIONS) { await completionsChat([{ role: 'system', content: 'Reply with one word.' }, { role: 'user', content: 'ready' }], []); return `openai:${CHAT_MODEL}:${servedModel}`; }
  if (GEMINI) { await geminiChat([{ role: 'system', content: 'Reply with one word.' }, { role: 'user', content: 'ready' }], [], 1); return `gemini:${geminiVersion}`; }
  const tags = await (await fetch(`${OLLAMA}/api/tags`)).json();
  const m = tags.models.find((x) => x.name === MODEL || x.name === `${MODEL}:latest`);
  if (!m) throw new Error(`model ${MODEL} is not pulled`);
  return m.digest;
}

export async function runOne({ scenario, arm, trial, dataset }) {
  const seed = trial;
  const box = makeToolbox(arm, { dataset, out: OUT, question: scenario.prompt });
  lastSpecs = box.specs;
  const messages = [{ role: 'system', content: SYSTEM }, { role: 'user', content: scenario.prompt }];
  const t0 = Date.now();
  let answer = null, rounds = 0, reminded = false, budgetSaid = false;
  // The memory arms look the question up before the model answers.
  if (FIRST_STEP.has(arm)) {
    const f = await box.first(scenario.prompt);
    messages.push({ role: 'assistant', content: '', tool_calls: [{ function: { name: f.name, arguments: f.args } }] },
      { role: 'tool', tool_name: f.name, content: JSON.stringify(f.result).slice(0, TOOL_RESULT_CHARS) });
    rounds = 1;
  }
  while (answer === null) {
    const tools = rounds < MAX_TOOL_ROUNDS ? box.specs : undefined;   // budget spent: answer without tools
    if (!tools && !budgetSaid) { budgetSaid = true; messages.push({ role: 'user', content: BUDGET_SPENT }); }
    const { message, usage, ms } = await chat(messages, tools, seed);
    box.events.push({ type: 'model', usage, latencyMs: ms });
    messages.push(message);
    const calls = message.tool_calls || [];
    if (calls.length && tools) {
      rounds++;
      for (const c of calls) {
        const result = await box.call(c.function.name, c.function.arguments);
        messages.push({ role: 'tool', tool_name: c.function.name, ...(c.id ? { tool_call_id: c.id } : {}), content: JSON.stringify(result).slice(0, TOOL_RESULT_CHARS) });
      }
      continue;
    }
    if (rounds === 0 && tools && !reminded) { reminded = true; messages.push({ role: 'user', content: LOOKUP_FIRST }); continue; }
    answer = String(message.content || '').trim();
    if (!answer && rounds >= MAX_TOOL_ROUNDS) answer = '(no answer)';
    else if (!answer) { messages.push({ role: 'user', content: 'Please give your final answer now.' }); answer = null; rounds = MAX_TOOL_ROUNDS; }
  }
  return { scenarioId: scenario.id, arm, trial, seed, model: MODEL, iteration: ITERATION, reminded, budgetSpent: budgetSaid, wallMs: Date.now() - t0, toolRounds: rounds,
    answer, evidenceIds: [...box.ledger], events: box.events, toolCalls: box.calls, transcript: messages };
}

async function main() {
  if (NO_GRAPH && ARMS.some((a) => a !== 'no_kg')) throw new Error('PILOT_NO_GRAPH=1 is for the no_kg arm alone');
  const st = NO_GRAPH ? { dataset: 'none', searchReady: true, world: WORLD } : state();
  if (!st?.dataset || !st.searchReady) throw new Error('Graph not ready: run graph-wograph.mjs setup first');
  // The graph must hold the same pack at the same moment as this run reads.
  if (JSON.stringify(st.world ?? null) !== JSON.stringify(WORLD)) throw new Error('PILOT_PACK or PILOT_AS_OF differs between setup and run');
  const digest = await modelDigest();
  const manifest = { schema: 'horizon/run/1', iteration: ITERATION, model: MODEL, modelDigest: digest, ...(GEMINI || CHAT_COMPLETIONS ? {} : { options: OPTIONS, think: false }),
    maxToolRounds: MAX_TOOL_ROUNDS, trials: TRIALS, arms: ARMS, sourceRevision: PACK.version, evalAt: PACK.evalAt,
    systemPromptSha256: createHash('sha256').update(SYSTEM).digest('hex'), harnessCommit: process.env.PILOT_HARNESS_SHA || null,
    dataset: st.dataset, startedAt: new Date().toISOString() };
  mkdirSync(`${OUT}/runs`, { recursive: true });
  writeFileSync(`${OUT}/manifest.json`, JSON.stringify(manifest, null, 2));
  for (let trial = 1; trial <= TRIALS; trial++) {
    if (ONLY_TRIAL && trial !== ONLY_TRIAL) continue;
    // Deterministic shuffle per trial so arm order cannot favour any arm.
    const jobs = SCENARIOS.flatMap((s) => ARMS.map((arm) => ({ s, arm })))
      .filter(({ s, arm }) => !ONLY || ONLY.includes(s.id) || ONLY.includes(arm))
      .map((j) => ({ ...j, k: createHash('sha256').update(`${trial}|${j.s.id}|${j.arm}`).digest('hex') }))
      .sort((a, b) => a.k.localeCompare(b.k));
    mkdirSync(`${OUT}/runs/${trial}`, { recursive: true });
    for (const { s, arm } of jobs) {
      const file = `${OUT}/runs/${trial}/${s.id}__${arm}.json`;
      if (existsSync(file)) continue;   // resumable
      const r = await runOne({ scenario: s, arm, trial, dataset: st.dataset });
      writeFileSync(file, JSON.stringify(r, null, 2));
      console.log(`trial ${trial} ${s.id} ${arm}: ${r.wallMs} ms, ${r.toolRounds} tool rounds, ${r.evidenceIds.length} records`);
    }
  }
  writeFileSync(`${OUT}/manifest.json`, JSON.stringify({ ...manifest, finishedAt: new Date().toISOString() }, null, 2));
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error('Stopped:', e.message); process.exit(1); });
