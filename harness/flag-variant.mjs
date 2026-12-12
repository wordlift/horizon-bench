/**
 * The newer-statement flag, as iteration 18 ran it (history/ITERATION-18.md). It was proposed for the production
 * lookup and measured there: nothing gained, so it was not adopted (a product decision of 12 Dec 2026). It lives here
 * only, as the tested variant of the arm `kg_lookup_fixes`. The function is the code that ran, unchanged.
 *
 * A shown linked record gets `newerStatement` when an open team statement returned to this conversation is about it
 * and was said after the record's date, or the record has none. The record is never dropped or marked ended.
 */
import { isEnded } from './vendor/prune-linked.mjs';

export const NEWER_STATEMENT = 'A colleague said something newer about a record shown here (newerStatement, the statement is in team): give both the record and the statement, say who said it and when, and read the CRM before stating the current value';
const laterThan = (a, b) => { const x = Date.parse(a), y = Date.parse(b); return Number.isNaN(x) || Number.isNaN(y) ? String(a) > String(b) : x > y; };
export function flagNewerStatements(entities, team = []) {
  const newest = (l) => (team ?? []).find((s) => s?.saidAt && (s.about ?? []).includes(l.iri) && (!l.recordedAt || laterThan(s.saidAt, l.recordedAt)));
  return entities.map((e) => ({ ...e, linked: (e.linked ?? []).map((l) => {
    const s = isEnded(l) ? null : newest(l); // an ended record already reads as past
    return s ? { ...l, newerStatement: { id: s.id, saidBy: s.saidBy ?? null, saidAt: s.saidAt } } : l;
  }) }));
}
