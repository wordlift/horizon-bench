import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { ROOT, json } from '../scripts/support.mjs';
import { render, rows, RUNS } from '../scripts/readme.mjs';

const files = (dir) => readdirSync(dir).filter((f) => f !== '.git' && f !== 'node_modules').flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? files(p) : [p]; });
const ALL = files(ROOT).map((p) => [relative(ROOT, p), readFileSync(p, 'utf8')]);

test('the README title and its tables are the ones generated from benchmark.json and history/results', () => {
  const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
  assert.equal(render(readme), readme, 'run: node scripts/readme.mjs --write');
  const { name, subtitle } = json('benchmark.json');
  assert.ok(readme.startsWith(`# ${name}: ${subtitle}\n`));
  assert.equal(rows().length, 22, 'every arm of every published run has a row');
  for (const r of rows()) assert.ok(r.strictA <= r.answers && r.strictB <= r.answers && (r.extraA === null || r.extraA >= r.strictA));
  assert.deepEqual(readdirSync(join(ROOT, 'history', 'results')).filter((d) => d !== 'h18-dry').sort(), RUNS.map((r) => r.dir).sort());
});

test('the sizes the README gives for the scenarios are the sizes of the files', () => {
  const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
  for (const id of ['deal-over-a-quarter', 'deal-over-a-quarter-v2', 'deal-over-a-quarter-v3']) {
    const n = json(`scenarios/horizons/${id}.json`).records.length, tag = id.replace('deal-over-a-quarter-', '-');
    assert.ok(readme.includes(`\`${tag}\`, ${n} records`), `${id} has ${n} records`);
  }
});

test('the result summaries hold numbers and ids, no answer text', () => {
  const longText = (v) => typeof v === 'string' && v.length > 200;
  const walk = (v, path) => { if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`); else assert.ok(!longText(v), `${path} is a long text`); };
  for (const [path, text] of ALL.filter(([p]) => p.startsWith('history/results/') && !p.includes('h18-dry'))) {
    const j = JSON.parse(text);
    walk(j, path);
    assert.ok(!/"(answer|transcript|prompt|text)"\s*:/.test(text), `${path} has an answer, a transcript or a text field`);
  }
});

// What must never be in this repository. Each pattern with the reason; fictional scenario names are not names of people.
const FORBIDDEN = [
  [/\/Users\/|\/home\/[a-z]|~\/[a-z]/, 'a local path'],
  [/\b(rino|lino|wocell|nanoclaw|onecli|sales-claw|kg-gate)\b/i, 'an internal name'],
  [/hubspot|slack/i, 'a vendor named where it is not needed'],
  [/#\d{2,}\b(?!\))/, 'an internal change number'],
  [/\b(pull request|PR) ?#?\d+|\bissue #?\d+/i, 'an internal change number'],
  [/[A-Za-z0-9._-]+@(?![a-z0-9.-]*\.example\b)[a-z0-9-]+\.[a-z]{2,}/, 'an email address that is not fictional'],
  [/\b[UCDW]0(?!EXAMPLE)[0-9A-Z]{8,}\b/, 'a chat identifier'],
  [/\b(AIza[0-9A-Za-z_-]{20,}|sk-[A-Za-z0-9]{20,}|xox[abp]-[A-Za-z0-9-]+|gh[pous]_[A-Za-z0-9]{20,})/, 'a key'],
  [/github\.com\/(?!wordlift\/horizon-bench\b)|\.internal\b|ts\.net\b|ngrok/i, 'a private host or repository'],
  [/\bowner (said|asked|agreed|decided)|\(Owner,/i, 'a decision attributed to a person'],
];
// Public service endpoints the code calls, and namespaces: the only hosts allowed.
const HOSTS = /https?:\/\/([a-z0-9.-]+)/gi;
const ALLOWED_HOSTS = new Set(['127.0.0.1', 'example.org', 'schema.org', 'www.w3.org', 'purl.org', 'api.wordlift.io', 'wordlift.io', 'wogra.ph', 'wor.ai', 'generativelanguage.googleapis.com',
  'api.openai.com', 'www.wikidata.org', 'datashapes.org', 'ns.adobe.com', 'huggingface.co', 'github.com']);

test('nothing private is in the repository', () => {
  for (const [path, text] of ALL) {
    if (path === 'test/repository.test.mjs') continue;   // this list itself
    for (const [re, why] of FORBIDDEN) { const m = re.exec(text); assert.equal(m && `${path}: ${m[0]}`, null, why); }
    for (const [, host] of text.matchAll(HOSTS)) assert.ok(ALLOWED_HOSTS.has(host.toLowerCase().replace(/\.$/, '')) || /\.example(\.org)?$/.test(host), `${path}: host ${host}`);
  }
});

test('the licences and the data statement are there', () => {
  assert.match(readFileSync(join(ROOT, 'LICENSE'), 'utf8'), /^MIT License/);
  assert.match(readFileSync(join(ROOT, 'LICENSE-DATA'), 'utf8'), /^Attribution 4\.0 International/);
  assert.match(readFileSync(join(ROOT, 'LICENSING.md'), 'utf8'), /CC BY 4\.0/);
  assert.match(readFileSync(join(ROOT, 'DATA.md'), 'utf8'), /fictional and generated/);
});
