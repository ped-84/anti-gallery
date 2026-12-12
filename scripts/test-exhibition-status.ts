/**
 * Exhibition status label tests (run by CI and qa/gate.sh): `npx tsx scripts/test-exhibition-status.ts`.
 * Escape 21 Azar 1405: in the «همه» tab about 30 finished shows said «در حال برگزاری (تا ۲۱ آبان)»
 * (and «Ongoing (Until …)» in English), because the card falls back to a gallery's last show.
 */
import assert from 'node:assert/strict';
import { getExhibitionStatus } from '../src/utils/persianUtils';
import { getExhibitionStatusEn } from '../src/utils/englishUtils';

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

// Dates far from today so the test does not depend on when it runs.
const ended = { openingDate: 'جمعه 2 آبان 1404', closingDate: '21 آبان 1404', fullDateRange: '2 آبان 1404 تا 21 آبان 1404' };
const running = { openingDate: 'جمعه 2 آبان 1404', closingDate: '21 آبان 1499', fullDateRange: '2 آبان 1404 تا 21 آبان 1499' };
const noDate = { openingDate: '', closingDate: '', fullDateRange: '' };

check('Persian: a finished show is marked ended, never «در حال برگزاری»', () => {
  const s = getExhibitionStatus(ended);
  assert.equal(s.isExpired, true);
  assert.equal(s.badgeType, 'ended');
  assert.ok(!s.statusBadge.includes('در حال برگزاری'), s.statusBadge);
  assert.ok(s.statusBadge.includes('پایان'), s.statusBadge);
  assert.ok(s.statusBadge.includes('۲۱ آبان'), s.statusBadge);
});

check('English: a finished show is marked ended, never «Ongoing»', () => {
  const s = getExhibitionStatusEn(ended);
  assert.equal(s.isExpired, true);
  assert.equal(s.badgeType, 'ended');
  assert.ok(!/Ongoing/.test(s.statusBadge), s.statusBadge);
  assert.ok(/Ended/.test(s.statusBadge), s.statusBadge);
});

check('a running show is still «در حال برگزاری» / Ongoing', () => {
  assert.equal(getExhibitionStatus(running).badgeType, 'ongoing');
  assert.ok(getExhibitionStatus(running).statusBadge.includes('در حال برگزاری'));
  assert.ok(/Ongoing/.test(getExhibitionStatusEn(running).statusBadge));
});

check('a show without a readable end date is not marked ended', () => {
  assert.equal(getExhibitionStatus(noDate).isExpired, false);
  assert.notEqual(getExhibitionStatus(noDate).badgeType, 'ended');
  assert.notEqual(getExhibitionStatusEn(noDate).badgeType, 'ended');
});

if (failed) {
  console.error(`\n${failed} status test(s) failed`);
  process.exit(1);
}
console.log('\nAll exhibition status tests passed.');
