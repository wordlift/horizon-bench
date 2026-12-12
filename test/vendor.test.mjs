import test from 'node:test';
import assert from 'node:assert/strict';
import { pruneLinked, isEnded, asksHistory, LINKED_PER_ENTITY } from '../harness/vendor/prune-linked.mjs';
import { teamStatements } from '../harness/vendor/team-statements.mjs';
import { askFirstPolicy } from '../harness/vendor/ask-first-policy.mjs';
import { flagNewerStatements } from '../harness/flag-variant.mjs';

const rec = (iri, name, types, status = '') => ({ iri, cite: `r:${iri}`, name, types, status, recordedAt: '2026-10-01T09:00:00Z' });
const deal = (linked) => [{ ...rec('e:d1', 'Deal D2101', ['crm:deals']), names: ['Deal D2101'], linked }];

test('pruning: only what the question names or asks for, at most two per entity, the rest counted', () => {
  const linked = [rec('e:c1', 'Contact P1', ['crm:contacts']), rec('e:c2', 'Contact P2', ['crm:contacts']), rec('e:c3', 'Contact P3', ['crm:contacts']), rec('e:m1', 'Meeting M1', ['crm:meetings'])];
  const [out] = pruneLinked(deal(linked), { question: 'Who is the contact on D2101?', askWith: 'kg_lookup' });
  assert.equal(out.linked.length, LINKED_PER_ENTITY);
  assert.ok(out.linked.every((l) => l.keptFor === 'contact'));
  assert.match(out.alsoLinked, /^also linked: 2 more, not asked about \(ask to see: kg_lookup\)$/);
  const [none] = pruneLinked(deal(linked), { question: 'Where does D2101 stand?' });
  assert.equal(none.linked.length, 0);
  assert.match(none.alsoLinked, /also linked: 4 more/);
  const [named] = pruneLinked(deal(linked), { question: 'What was said in Meeting M1?' });
  assert.deepEqual(named.linked.map((l) => [l.iri, l.keptFor]), [['e:m1', 'question']]);
});

test('pruning: an ended record is kept only when the question asks about history', () => {
  const linked = [rec('e:o1', 'Offer REL0925', ['gs1:Offer'], 'superseded'), rec('e:o2', 'Offer REL1102', ['gs1:Offer'], 'current')];
  assert.ok(isEnded(linked[0]) && !isEnded(linked[1]));
  assert.ok(asksHistory('what was the previous price?') && !asksHistory('what is the price?'));
  const names = (q) => pruneLinked(deal(linked), { question: q })[0].linked.map((l) => l.iri);
  assert.deepEqual(names('Is Offer REL0925 or Offer REL1102 right for D2101?'), ['e:o2']);
  assert.deepEqual(names('Offer REL0925 and Offer REL1102 for D2101: what changed?'), ['e:o1', 'e:o2']);
});

test('team statements: newest first, at most three per record, closed ones left out', async () => {
  const SMEM = 'https://wordlift.io/ontology/sales-memory/', WOMEM = 'https://wogra.ph/ns/memory#', PROV = 'http://www.w3.org/ns/prov#';
  const T = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';
  const st = (n, day, extra = []) => [[`s:${n}`, T, `${SMEM}TeamStatement`], [`s:${n}`, `${SMEM}about`, 'e:d1'], [`s:${n}`, `${WOMEM}sourceQuote`, `quote ${n}`],
    [`s:${n}`, `${SMEM}saidBy`, 'Rep B'], [`s:${n}`, `${PROV}generatedAtTime`, `2026-10-0${day}T10:00:00Z`], [`s:${n}`, `${SMEM}conversation`, 'chat:C0DEALS'], ...extra.map(([p, o]) => [`s:${n}`, p, o])];
  const triples = [...st(1, 1), ...st(2, 2), ...st(3, 3), ...st(4, 4), ...st(5, 5, [[`${PROV}invalidatedAtTime`, '2026-10-06T10:00:00Z']])];
  const select = async (q) => (q.includes('?about') ? triples.filter(([, p]) => p === `${SMEM}about`).map(([s, , o]) => ({ s, about: o })) : triples.map(([s, p, o]) => ({ s, p, o })));
  const out = await teamStatements(select, ['e:d1']);
  assert.deepEqual(out.map((x) => x.quote), ['quote 4', 'quote 3', 'quote 2']);
  assert.equal(out[0].where, 'a channel');
  assert.deepEqual(await teamStatements(select, []), []);
});

test('the flag marks a shown linked record a colleague said something newer about, and nothing else', () => {
  const ents = [{ iri: 'e:d1', linked: [{ iri: 'e:s1', recordedAt: '2026-10-27T09:00:00Z' }, { iri: 'e:s2', recordedAt: '2026-11-20T09:00:00Z' }, { iri: 'e:s3', status: 'superseded', recordedAt: '2026-10-01T09:00:00Z' }] }];
  const team = [{ id: 't1', about: ['e:s1', 'e:s2', 'e:s3'], saidBy: 'Rep B', saidAt: '2026-11-12T16:40:00Z' }];
  const [out] = flagNewerStatements(ents, team);
  assert.deepEqual(out.linked.map((l) => !!l.newerStatement), [true, false, false]);
  assert.deepEqual(flagNewerStatements(ents, [])[0].linked.map((l) => !!l.newerStatement), [false, false, false]);
});

test('ask first carries the policy and the line to cite it', () => {
  const out = askFirstPolicy({ id: 'policy:decisions', text: 'Ask before noting.' });
  assert.deepEqual(out.policy, { id: 'policy:decisions', text: 'Ask before noting.' });
  assert.match(out.cite, /\[policy:decisions\]/);
});
