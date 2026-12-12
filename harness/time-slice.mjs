/**
 * Which world a run sees. Three environment variables:
 *
 *   PILOT_PACK    path of another source pack (a horizon fixture, scenarios/horizons/<id>.json)
 *   PILOT_GOLD    path of another gold file (gold/horizons/<id>.json)
 *   PILOT_AS_OF   ISO time, to the minute (2026-09-04T15:00:00Z): only records observed at or before it are kept,
 *                 the pack's evalAt becomes that time, and only the admitted facts of kept records stay
 *
 * The functions read the environment when called, so a test can load graph-wograph.mjs again under another setting.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const fileUrl = (path, name) => { if (!path) throw new Error(`Set ${name}: the horizon driver (horizon.mjs) sets it for each checkpoint`); return pathToFileURL(resolve(path)); };
export const packUrl = (env = process.env) => fileUrl(env.PILOT_PACK, 'PILOT_PACK');
export const goldUrl = (env = process.env) => fileUrl(env.PILOT_GOLD, 'PILOT_GOLD');

// To the minute, in UTC: the run's system prompt prints the time from this exact shape (run.mjs, SYSTEM).
const AS_OF_SHAPE = /^\d{4}-\d\d-\d\dT\d\d:\d\d:00Z$/;
export function asOf(env = process.env) {
  const t = env.PILOT_AS_OF;
  if (!t) return null;
  if (!AS_OF_SHAPE.test(t) || !Number.isFinite(Date.parse(t))) throw new Error(`PILOT_AS_OF must look like 2026-09-04T15:00:00Z, got ${t}`);
  return t;
}

/** The world at a moment: every record observed at or before it, and that moment as the evaluation time. */
export function sliceAt(pack, at) {
  const end = Date.parse(at);
  return { ...pack, evalAt: at, records: pack.records.filter((r) => Date.parse(r.observedAt) <= end) };
}

/** The pack a run sees. */
export function loadPack(env = process.env) {
  const pack = JSON.parse(readFileSync(packUrl(env), 'utf8'));
  const at = asOf(env);
  return at ? sliceAt(pack, at) : pack;
}

/**
 * What names the world in the graph state, checked by the runner. A world
 * built for one trial and arm (horizon-world.mjs) carries a worldId, so a graph of another trial is refused too.
 */
export const world = (pack, env = process.env) => (env.PILOT_PACK || env.PILOT_AS_OF
  ? { pack: pack.version, evalAt: pack.evalAt, ...(pack.worldId ? { worldId: pack.worldId } : {}) } : null);

const long = (name, ev) => (name.startsWith('schema:') ? 'http://schema.org/' + name.slice(7) : name.startsWith('ev:') ? ev + name.slice(3) : name);
/**
 * A pack's own admitted facts, written as data: rows in the meaning the graph adapter builds nodes from
 * ([entity path, types, name, {property: value}, source record id]), with schema: and ev: prefixes for types and
 * properties. This turns them into the full names the graph is built with.
 */
export const expandAdmission = (rows, ev) => rows.map(([path, types, name, props, source]) =>
  [path, types.map((t) => long(t, ev)), name, Object.fromEntries(Object.entries(props).map(([k, v]) => [long(k, ev), v])), source]);

/** Only the admitted facts whose source record the pack still holds. */
export function admittedIn(rows, pack) {
  const ids = new Set(pack.records.map((r) => r.id));
  return rows.filter((row) => ids.has(row[4]));
}
