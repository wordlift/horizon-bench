#!/usr/bin/env node
/**
 * Blinding and trace assembly.
 *
 *   PILOT_OUT=... node harness/blind.mjs queue    # runs -> annotation/queue.json (arm hidden) + key.json
 *   PILOT_OUT=... node harness/blind.mjs traces   # queue key + annotation/annotations.json + runs -> traces.json
 *   (ANNOTATIONS=annotations-indep.json TRACES=traces-indep.json pick another annotation set)
 *
 * The annotator sees only {item, scenarioId, prompt, answer}; item order is random and the
 * arm/trial key is kept in a separate file.
 */
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'node:fs';
import { randomBytes, createHash } from 'node:crypto';
import { PACK, GOLD_URL } from './world.mjs';

const OUT = process.env.PILOT_OUT;
if (!OUT) { console.error('Set PILOT_OUT'); process.exit(2); }
const RECORDS = new Map(PACK.records.map((r) => [r.id, r]));
const GOLD = JSON.parse(readFileSync(GOLD_URL, 'utf8'));
const PROMPTS = new Map(GOLD.scenarios.map((s) => [s.id, s.prompt]));

function runs() {
  const out = [];
  for (const t of readdirSync(`${OUT}/runs`)) for (const f of readdirSync(`${OUT}/runs/${t}`))
    if (f.endsWith('.json')) out.push(JSON.parse(readFileSync(`${OUT}/runs/${t}/${f}`, 'utf8')));
  return out;
}

function queue() {
  mkdirSync(`${OUT}/annotation`, { recursive: true });
  if (existsSync(`${OUT}/annotation/key.json`)) throw new Error('queue already built; refusing to re-shuffle');
  const items = runs().map((r) => ({ item: randomBytes(4).toString('hex'), r }))
    .sort((a, b) => a.item.localeCompare(b.item));
  writeFileSync(`${OUT}/annotation/queue.json`, JSON.stringify(items.map(({ item, r }) =>
    ({ item, scenarioId: r.scenarioId, prompt: PROMPTS.get(r.scenarioId), answer: r.answer })), null, 2));
  writeFileSync(`${OUT}/annotation/key.json`, JSON.stringify(Object.fromEntries(items.map(({ item, r }) => [item, { arm: r.arm, trial: r.trial, scenarioId: r.scenarioId }])), null, 2));
  console.log(`${items.length} items queued`);
}

const TOOL_EVIDENCE = new Set(['record_decision']);
function toolResults(r) {
  const out = [];
  for (const m of r.transcript || []) {
    if (m.role !== 'tool' || !TOOL_EVIDENCE.has(m.tool_name)) continue;
    try { const c = JSON.parse(m.content); if (typeof c?.status === 'string') out.push({ tool: m.tool_name, status: c.status }); } catch { /* not JSON: no result */ }
  }
  return out;
}

function traces() {
  const key = JSON.parse(readFileSync(`${OUT}/annotation/key.json`, 'utf8'));
  const ann = JSON.parse(readFileSync(`${OUT}/annotation/${process.env.ANNOTATIONS || 'annotations.json'}`, 'utf8'));
  const byRun = new Map(runs().map((r) => [`${r.arm}|${r.trial}|${r.scenarioId}`, r]));
  const end = Date.parse(PACK.evalAt);
  const out = [];
  for (const [item, k] of Object.entries(key)) {
    const a = ann[item];
    if (!a) throw new Error(`item ${item} not annotated`);
    const r = byRun.get(`${k.arm}|${k.trial}|${k.scenarioId}`);
    out.push({
      schema: 'horizon/trace/1', scenarioId: r.scenarioId, arm: r.arm, trial: r.trial,
      // A run file marked `simulated` (the hand-written example of examples/) is never reported as measured.
      mode: r.simulated ? 'simulated' : 'measured',
      sourceRevision: PACK.version, principal: 'sandbox-agent',
      // Tool-level isolation (no graph tool registered for no_kg; no generic network tool for any arm) and
      // server-side evidence ledger. Not a third-party attestation.
      ingressAttested: true, isolationAttested: true,
      // Sandbox clock frozen at the pack's evalAt; latency is the measured wall time.
      startedAt: new Date(end - r.wallMs).toISOString(), finishedAt: new Date(end).toISOString(),
      sourceEvidence: r.evidenceIds.map((id) => RECORDS.get(id)).filter(Boolean).map((e) => ({ id: e.id, sourceSystem: e.sourceSystem,
        sourceRevision: e.sourceRevision, observedAt: e.observedAt, verified: e.verified, authorized: e.authorized })),
      answer: { claims: a.claims, nextActions: a.nextActions },
      events: r.events,
      // What the rule-enforcing tools answered in this run (server side, from the transcript), so the
      // scorer can take the tool's answer as evidence (a gold facet's toolEvidence).
      toolResults: toolResults(r),
      costCoverage: { allSourceSystemRequests: true, kgRefreshAndIngestionIncluded: false, infrastructureAmortized: false, modelBillingVerified: false },
      annotation: { item, annotator: a.annotator || 'unspecified' },
    });
  }
  writeFileSync(`${OUT}/${process.env.TRACES || 'traces.json'}`, JSON.stringify({ runs: out }, null, 2));
  console.log(`${out.length} traces; sha256 ${createHash('sha256').update(JSON.stringify(out)).digest('hex').slice(0, 16)}`);
}

const cmd = { queue, traces }[process.argv[2]];
if (!cmd) { console.error('usage: queue | traces'); process.exit(2); }
cmd();
