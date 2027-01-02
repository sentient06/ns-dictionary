/**
 * Builds a small fixture site in a temporary directory and checks that
 * community acceptance is presented consistently everywhere.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, cpSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import {
  LEVELS, UNRATED, INTERPRETATION_GUIDANCE, parseRating, levelFor, communityAcceptance, scaleDocument,
} from '../lib/acceptance-scale.mjs';
import { csvTextToWords } from '../lib/csv-parser.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
let dir;
const out = (path) => readFileSync(join(dir, 'docs', path), 'utf-8');

function word(id, confidence, type = 'neologism') {
  return {
    uuid: `${id}-${type}-${confidence}`, id, sindarin: id, english: [`gloss ${id}`], grammar: ['noun'],
    type, source: 'Test', confidence, etymology: { root_refs: [], elements: [] }, references: [], notes: '',
    swadesh100: null, swadesh207: null, leipzig_jakarta: null, ids_chapter: 'test',
  };
}

const { confidence: _, ...missing } = word('missing', null);
const FIXTURES = [
  ...LEVELS.map(({ level }) => word(`level${level}`, level)),
  word('unrated', null),
  missing,
  word('multi', 2), word('multi', 0), word('multi', null),
  word('proposed', 0, 'proposed'),
  word('reconstructed', 5, 'reconstructed'),
  word('attested', null, 'attested'),
];

before(() => {
  dir = mkdtempSync(join(tmpdir(), 'ns-dictionary-'));
  for (const path of ['build.mjs', 'lib', 'templates', 'static/js', 'static/css']) {
    cpSync(join(ROOT, path), join(dir, path), { recursive: true });
  }
  mkdirSync(join(dir, 'data'));
  writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
  writeFileSync(join(dir, 'data', 'words.json'), JSON.stringify(FIXTURES));
  writeFileSync(join(dir, 'data', 'roots.json'), '[]');
  execFileSync(process.execPath, ['build.mjs', '--full'], { cwd: dir });
});

after(() => rmSync(dir, { recursive: true, force: true }));

const sections = (html) => html.match(/<section class="community-acceptance"[\s\S]*?<\/section>/g) || [];

function assertRated(section, level) {
  const { label, description } = LEVELS[level];
  assert.ok(section.includes(`data-acceptance-level="${level}" data-acceptance-label="${label}"`));
  assert.ok(section.includes(`${level}/5 — ${label}`));
  assert.ok(section.includes(description));
  assert.ok(section.includes(`aria-hidden="true">${'✦'.repeat(level)}${'✧'.repeat(5 - level)}<`));
  assert.ok(section.includes('why.html#community-acceptance'));
}

function assertUnrated(section) {
  assert.ok(section.includes(UNRATED.label) && section.includes(UNRATED.description));
  assert.doesNotMatch(section, /[✦✧]|\/5|data-acceptance-level/);
}

test('entry pages explain every level in the initial HTML', () => {
  for (const { level } of LEVELS) {
    const found = sections(out(`words/level${level}.html`));
    assert.equal(found.length, 1);
    assertRated(found[0], level);
  }
});

test('null and missing ratings are unrated, never zero', () => {
  for (const id of ['unrated', 'missing', 'attested']) assertUnrated(sections(out(`words/${id}.html`))[0]);
});

test('each sense shows its own rating', () => {
  const found = sections(out('words/multi.html'));
  assert.equal(found.length, 3);
  assertRated(found[0], 2);
  assertRated(found[1], 0);
  assertUnrated(found[2]);
});

test('ratings are shown for every word type, on entries and lists', () => {
  assertRated(sections(out('words/proposed.html'))[0], 0);
  assertRated(sections(out('words/reconstructed.html'))[0], 5);
  const line = (id) => out('sindarin-english.html').match(new RegExp(`<li[^>]*>(?:(?!</li>)[\\s\\S])*words/${id}\\.html[\\s\\S]*?</li>`))[0];
  assert.ok(line('proposed').includes('Community acceptance 0/5 — Unreviewed'));
  assert.ok(line('reconstructed').includes('Community acceptance 5/5 — Recommended'));
  assert.doesNotMatch(line('attested'), /Community acceptance|[✦✧]/);
});

test('lexicon.json keeps confidence and derives community_acceptance from it', () => {
  const lexicon = JSON.parse(out('lexicon.json'));
  assert.ok(Array.isArray(lexicon));
  const senses = lexicon.flatMap((entry) => entry.senses);
  assert.equal(senses.length, FIXTURES.length);
  for (const sense of senses) {
    assert.ok('confidence' in sense && 'community_acceptance' in sense);
    if (sense.confidence === null) assert.equal(sense.community_acceptance, null);
    else assert.deepEqual(sense.community_acceptance, communityAcceptance(sense.confidence));
  }
  assert.deepEqual(lexicon.find((e) => e.id === 'multi').senses.map((s) => s.confidence), [2, 0, null]);
});

test('published scale, explanation, filter and README agree', () => {
  assert.deepEqual(JSON.parse(out('acceptance-scale.json')), scaleDocument());
  const why = out('why.html');
  const search = out('search.html');
  assert.ok(why.includes('id="community-acceptance"'));
  for (const { level, label, description } of LEVELS) {
    assert.ok(why.includes(`${level}/5 — ${label}`) && why.includes(description));
    assert.ok(search.includes(`<option value="${level}">${level} — ${label}</option>`));
  }
  assert.ok(why.includes(UNRATED.description));
  assert.ok(out('index.html').includes('why.html#community-acceptance'));
  assert.ok(readFileSync(join(ROOT, 'README.md'), 'utf-8').includes(INTERPRETATION_GUIDANCE));
});

test('invalid ratings are never mistaken for zero', (t) => {
  t.mock.method(console, 'warn', () => {});
  assert.equal(parseRating('0'), 0);
  assert.equal(parseRating('5.0'), 5);
  for (const cell of ['', '  ', undefined, null, '6', '-1', '2.5', '3?', 'high']) assert.equal(parseRating(cell), null);
  for (const value of [6, -1, 2.5, '3', '', NaN]) assert.throws(() => levelFor(value, 'test'), /Invalid confidence/);
  const words = csvTextToWords('uuid,sindarin,confidence\na,zero,0\nb,blank,\nc,bad,9\n');
  assert.deepEqual(words.map((w) => w.confidence), [0, null, null]);
});

/** Run the real dictionary.js against the smallest DOM that mountSearch needs. */
async function search(settings = {}, query = '', url = '') {
  const elements = {};
  const make = (props = {}) => ({ value: '', innerHTML: '', textContent: '', addEventListener() {}, appendChild() {}, ...props });
  for (const id of ['q', 'results', 'error', 'status', 'fType', 'fGram', 'fConf', 'fLongman']) elements[id] = make();
  for (const id of ['fSin', 'fEng', 'fRoot', 'fNotes', 'fCat']) elements[id] = make({ checked: true });
  for (const [id, value] of Object.entries(settings)) elements[id].value = value;
  elements.q.value = query;
  const root = { querySelector: (selector) => elements[selector.slice(1)] };
  vm.runInNewContext(readFileSync(join(dir, 'docs/js/dictionary.js'), 'utf-8'), {
    document: {
      readyState: 'complete', currentScript: null, addEventListener() {}, createElement: () => make(),
      querySelectorAll: () => [], querySelector: () => null,
      getElementById: (id) => (id === 'search-app' ? root : null),
    },
    location: { pathname: '/search.html', search: url },
    URLSearchParams, setTimeout, clearTimeout,
    fetch: async () => ({ ok: true, json: async () => JSON.parse(out('lexicon.json')) }),
  });
  await new Promise((resolve) => setTimeout(resolve, 20));
  const html = elements.results.innerHTML;
  return { html, ids: [...html.matchAll(/class="preview-word" href="words\/([^.]+)\.html"/g)].map((m) => m[1]).sort() };
}

test('search filters separate zero, minimum level, unrated and all', async () => {
  assert.deepEqual((await search({ fConf: '0' })).ids, ['level0', 'multi', 'proposed']);
  assert.deepEqual((await search({ fConf: '1' })).ids, ['level1']);
  assert.deepEqual((await search({ fConf: '3+' })).ids, ['level3', 'level4', 'level5', 'reconstructed']);
  assert.deepEqual((await search({ fConf: 'unrated' })).ids, ['attested', 'missing', 'multi', 'unrated']);
  assert.equal((await search({}, 'gloss')).ids.length, new Set(FIXTURES.map((w) => w.id)).size);
});

test('search results state the rating in words, for every type', async () => {
  const zero = (await search({}, 'proposed')).html;
  assert.match(zero, /<a href="why\.html#community-acceptance">Community acceptance<\/a> 0\/5 — Unreviewed/);
  const unrated = (await search({}, 'attested')).html;
  assert.match(unrated, /Community acceptance<\/a>: Unrated/);
  assert.doesNotMatch(unrated, /[✦✧]|\/5/);
});

test('saved ?q= links still work', async () => {
  assert.deepEqual((await search({}, '', '?q=level3')).ids, ['level3']);
});
