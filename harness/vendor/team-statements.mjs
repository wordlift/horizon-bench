/**
 * VENDORED, unchanged, from the team memory of a sales assistant in production (copied 12 Dec 2026).
 *
 * What colleagues said about the given records, newest first: at most `perRecord` per record and `max` in all;
 * closed (corrected) and hidden statements left out. `select(query)` runs a SPARQL SELECT and returns rows of plain
 * values. Two plain queries, joined here.
 *
 * A statement is a smem:TeamStatement: smem:about (the records), womem:sourceQuote (verbatim), smem:saidBy,
 * prov:generatedAtTime, smem:conversation, womem:status. It is kept as proposed and ends nothing.
 */
const SMEM = 'https://wordlift.io/ontology/sales-memory/';
const WOMEM = 'https://wogra.ph/ns/memory#';
const PROV = 'http://www.w3.org/ns/prov#';
const SCHEMA = 'http://schema.org/';
const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';
const KIND = `${SMEM}statementKind-`; // 1.5.0: the kind is a concept; before, a plain string
const STATEMENT_ID = /^[0-9a-f]{32}$/;
const SAFE_IRI = /^[A-Za-z][A-Za-z0-9+.-]*:[^\s<>"{}|\\^`]+$/;

export async function teamStatements(select, iris, { signal, perRecord = 3, max = 8 } = {}) {
  const subjects = [...new Set(iris.filter((i) => typeof i === 'string' && SAFE_IRI.test(i)))].slice(0, 30);
  if (!subjects.length) return [];
  const hits = await select(`SELECT ?s ?about WHERE { VALUES ?about { ${subjects.map((i) => `<${i}>`).join(' ')} } ?s <${SMEM}about> ?about }`, { signal });
  const ids = [...new Set(hits.map((r) => r.s))].filter((i) => SAFE_IRI.test(i)).slice(0, 80);
  if (!ids.length) return [];
  const rows = await select(`SELECT ?s ?p ?o WHERE { VALUES ?s { ${ids.map((i) => `<${i}>`).join(' ')} } ?s ?p ?o }`, { signal });
  const by = new Map();
  for (const { s, p, o } of rows) {
    const x = by.get(s) ?? by.set(s, { id: s.split('/').pop(), types: [], about: [] }).get(s);
    if (p === RDF_TYPE) x.types.push(o);
    else if (p === `${SMEM}about`) x.about.push(o);
    else if (p === `${WOMEM}sourceQuote`) x.quote = o;
    else if (p === `${SCHEMA}description`) x.summary = o;
    else if (p === `${SMEM}statementKind`) x.kind = String(o).startsWith(KIND) ? String(o).slice(KIND.length) : o;
    else if (p === `${SMEM}saidBy`) x.saidBy = o;
    else if (p === `${PROV}generatedAtTime`) x.saidAt = o;
    else if (p === `${SMEM}conversation`) x.conversation = o;
    else if (p === `${SMEM}validUntil` || p === `${PROV}invalidatedAtTime`) x.closed = true; // corrected: before 1.5.0, and now
    else if (p === `${WOMEM}status`) x.status = o;
  }
  const open = [...by.values()].filter((x) => x.types.includes(`${SMEM}TeamStatement`) && !x.closed && x.quote
    && ![`${WOMEM}Deprecated`, `${WOMEM}Redacted`].includes(x.status)).sort((a, b) => String(b.saidAt).localeCompare(String(a.saidAt)));
  const perCount = new Map();
  const out = [];
  for (const x of open) {
    const relevant = x.about.filter((a) => subjects.includes(a));
    if (relevant.length && relevant.every((a) => (perCount.get(a) ?? 0) >= perRecord)) continue;
    for (const a of relevant) perCount.set(a, (perCount.get(a) ?? 0) + 1);
    out.push({ id: x.id, about: x.about, quote: x.quote, summary: x.summary ?? null, kind: x.kind ?? null, saidBy: x.saidBy ?? null, saidAt: x.saidAt ?? null,
      where: String(x.conversation ?? '').includes(':D') ? 'a direct message' : 'a channel' });
    if (out.length >= max) break;
  }
  return out;
}
