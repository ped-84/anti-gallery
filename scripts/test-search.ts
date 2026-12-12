/**
 * Search regression tests (run by qa/gate.sh): `npx tsx scripts/test-search.ts`.
 * Escape 21 Azar 1405: «کریمخان» found 12 galleries, «کریم‌خان» and «کریم خان» found 24.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeForSearch, searchIncludes, matchesAtWordStart } from '../src/utils/persianUtils';

let failed = 0;
const check = (name: string, fn: () => void) => {
  try {
    fn();
    console.log(`✔ ${name}`);
  } catch (e) {
    failed++;
    console.error(`✘ ${name}\n  ${(e as Error).message}`);
  }
};

const q = (s: string) => normalizeForSearch(s);

check('joined, spaced and ZWNJ forms of a word match each other (anywhere)', () => {
  for (const text of ['خیابان کریمخان', 'خیابان کریم خان', 'خیابان کریم‌خان']) {
    for (const query of ['کریمخان', 'کریم خان', 'کریم‌خان']) {
      assert.ok(searchIncludes(text, q(query)), `«${query}» should find «${text}»`);
    }
  }
});

check('joined, spaced and ZWNJ forms match at a word start (addresses)', () => {
  for (const text of ['تهران، کریمخان زند', 'تهران، کریم خان زند', 'تهران، کریم‌خان زند']) {
    for (const query of ['کریمخان', 'کریم خان', 'کریم‌خان', 'کریم']) {
      assert.ok(matchesAtWordStart(text, q(query)), `«${query}» should find «${text}»`);
    }
  }
});

check('word-start rule still holds: «ارسیا» does not match «پارسیان»', () => {
  assert.equal(matchesAtWordStart('خیابان پارسیان', q('ارسیا')), false);
  assert.equal(matchesAtWordStart('خیابان پارسی ان', q('ارسیا')), false);
});

check('Arabic keyboard letters still match', () => {
  assert.ok(searchIncludes('گالری سیحون', q('سيحون')));
  assert.ok(matchesAtWordStart('خیابان کریمخان', q('كريمخان')));
});

check('empty query matches nothing at word start', () => {
  assert.equal(matchesAtWordStart('کریمخان', ''), false);
});

check('seed data: «کریمخان», «کریم خان» and «کریم‌خان» find the same addresses', () => {
  const raw = JSON.parse(readFileSync(new URL('../src/data/galleries.json', import.meta.url), 'utf8'));
  const galleries: { addressFa?: string; address?: string }[] = Array.isArray(raw) ? raw : raw.galleries;
  const count = (query: string) =>
    galleries.filter((g) => matchesAtWordStart(g.addressFa || g.address, q(query))).length;
  const joined = count('کریمخان');
  const spaced = count('کریم خان');
  const zwnj = count('کریم‌خان');
  assert.ok(spaced > 0, 'seed should have Karimkhan addresses');
  assert.equal(joined, spaced, `joined ${joined} vs spaced ${spaced}`);
  assert.equal(zwnj, spaced, `zwnj ${zwnj} vs spaced ${spaced}`);
});

if (failed) {
  console.error(`\n${failed} search test(s) failed`);
  process.exit(1);
}
console.log('\nAll search tests passed.');
