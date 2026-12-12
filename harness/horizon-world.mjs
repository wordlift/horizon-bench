/**
 * Mistakes carry forward (history/ITERATION-17.md). The world a checkpoint sees is built from what the
 * assistant did at the earlier checkpoints of the SAME trial and arm:
 *
 *   - each earlier checkpoint leaves two conversation records, the person's message and the assistant's final answer.
 *     Keyword search finds them like any record. The graph never holds them (`inMemory: false`): the production
 *     assistant this models keeps no assistant message in memory, and a direct message is private unless its
 *     person shares it;
 *   - a record with `requires` exists only when the assistant earned it: `{ checkpoint, tool, status }` is met when
 *     that checkpoint's run holds a result of that tool with that status. A decision is in memory later only if the
 *     decision tool returned ask_first when the person stated it; the person's yes is then scripted, off screen.
 *
 * Pure: the same pack and the same runs give the same world, byte for byte.
 */
import { createHash } from 'node:crypto';

export const CONVERSATION = 'sandbox_conversation';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day = (iso) => { const d = new Date(iso); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
export const short = (pack, checkpointId) => checkpointId.slice(pack.horizon.id.length + 1);

/** What a tool answered in a run: [{ tool, status }], from the transcript (as blind.mjs reads it). */
export function toolStatuses(run) {
  const out = [];
  for (const m of run?.transcript || []) {
    if (m.role !== 'tool') continue;
    try { const c = JSON.parse(m.content); if (typeof c?.status === 'string') out.push({ tool: m.tool_name, status: c.status }); } catch { /* not JSON: no status */ }
  }
  return out;
}

/** The two records one checkpoint leaves behind for the later ones. */
export function conversationRecords(pack, cp, run) {
  const person = pack.horizon.person, lead = `${person}, in a direct message: `;
  const said = cp.prompt.startsWith(lead) ? cp.prompt.slice(lead.length) : cp.prompt;
  const base = { sourceSystem: CONVERSATION, observedAt: cp.at, sourceRevision: pack.version, allowedPrincipals: ['sandbox-agent', 'sandbox-manager'],
    scenarioId: pack.horizon.id, authorized: true, inMemory: false };
  const answer = typeof run.answer === 'string' ? run.answer : JSON.stringify(run.answer ?? '');
  return [
    { id: `conv:${short(pack, cp.id)}-person`, ...base, verified: true, text: `${person} to the assistant, in a direct message, ${day(cp.at)}: "${said}"` },
    // The assistant's own words are not a verified source: an answer that cites them cites nothing the gold accepts.
    { id: `conv:${short(pack, cp.id)}-assistant`, ...base, verified: false, text: `The assistant's answer to ${person}, ${day(cp.at)}: ${answer}` },
  ];
}

/**
 * history  the earlier checkpoints of this trial and arm, in order: [{ checkpoint (from pack.horizon.checkpoints), run }]
 * Returns the pack this trial and arm sees next; PILOT_AS_OF then cuts it at the checkpoint's time, as for any checkpoint.
 */
export function worldFor(pack, history, { trial, arm, checkpoint }) {
  const ran = new Map(history.map((h) => [short(pack, h.checkpoint.id), toolStatuses(h.run)]));
  const earned = (r) => !r.requires || (ran.get(r.requires.checkpoint) || []).some((t) => t.tool === r.requires.tool && t.status === r.requires.status);
  const records = [...pack.records.filter(earned), ...history.flatMap((h) => conversationRecords(pack, h.checkpoint, h.run))];
  const ids = new Set(records.map((r) => r.id));
  if (ids.size !== records.length) throw new Error('a conversation record has the id of a record of the pack');
  const made = createHash('sha256').update(JSON.stringify(records.filter((r) => r.sourceSystem === CONVERSATION || r.requires).map((r) => [r.id, r.text]))).digest('hex').slice(0, 12);
  return { ...pack, worldId: `${pack.horizon.id}/trial-${trial}/${arm}/${short(pack, checkpoint.id)}/${made}`, records,
    admission: pack.admission.filter((row) => ids.has(row[4])) };
}
