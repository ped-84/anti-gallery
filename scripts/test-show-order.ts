import assert from 'node:assert/strict';
import { test } from 'node:test';
import rules from './show-order.cjs';

const today = 14051010;
const show = (openingDate: string, closingDate: string, eventId: number) => ({ openingDate, closingDate, eventId });
const running = show('جمعه 4 دی 1405', '18 دی 1405', 100);
const announced = show('جمعه 11 دی 1405', '22 دی 1405', 200);
const later = show('جمعه 18 دی 1405', '29 دی 1405', 300);

test('an announced show never replaces a running one, and takes its place once it opens', () => {
  assert.equal(rules.isNewerExhibitionCandidate(announced, running, today), false);
  assert.equal(rules.isNewerExhibitionCandidate(running, announced, today), true);
  assert.equal(rules.isNewerExhibitionCandidate(announced, running, 14051011), true);
});

test('of two announced shows the one that opens first is shown; a finished show is always replaced', () => {
  assert.equal(rules.isNewerExhibitionCandidate(later, announced, today), false);
  assert.equal(rules.isNewerExhibitionCandidate(announced, later, today), true);
  assert.equal(rules.isNewerExhibitionCandidate(announced, show('جمعه 20 آذر 1405', '9 دی 1405', 1), today), true);
});

test('only shows opening within a week are taken, once each', () => {
  const now = new Date('2026-12-31T12:00:00Z'); // 10 دی in Tehran
  const e = (Id: number, DateS: string) => ({ Id, DateS });
  const taken = rules.takeUpcoming(
    [e(1, '2027-01-01T00:00:00'), e(1, '2027-01-01T00:00:00'), e(2, '2027-01-07T00:00:00'), e(3, '2027-01-08T00:00:00'), e(4, ''), e(5, '2027-01-01T00:00:00')],
    [e(5, '2027-01-01T00:00:00')],
    now
  );
  assert.deepEqual(taken.map((x: { Id: number }) => x.Id), [1, 2]);
  assert.equal(rules.weekdayFa('2027-01-01T00:00:00'), 'جمعه');
  assert.equal(rules.weekdayFa('2027-01-02T00:00:00'), 'شنبه');
});

test('a stored show that moved further out is still read, so it gets its new date', () => {
  const taken = rules.takeUpcoming([{ Id: 7, DateS: '2027-01-29T00:00:00' }], [], new Date('2026-12-31T12:00:00Z'), new Set([7]));
  assert.deepEqual(taken.map((x: { Id: number }) => x.Id), [7]);
});

test('a postponed announced show takes its new date', () => {
  const moved = show('جمعه 29 دی 1405', '10 بهمن 1405', announced.eventId);
  assert.equal(rules.isNewerExhibitionCandidate(moved, announced, today), true);
});

test('a kind-of-show label in the artist field keeps the name already known', () => {
  assert.equal(rules.isPlaceholderArtist('نمایشگاه انفرادی'), true);
  assert.equal(rules.isPlaceholderArtist('نمایشگاه گروهی عکس'), true);
  assert.equal(rules.isPlaceholderArtist('بهارک کشانی'), false);
  const darz = { eventId: -217446, title: 'امتداد یک مکان', openingDate: 'جمعه 11 دی 1405', artist: 'بهارک کشانی' };
  assert.equal(rules.knownArtist([darz], 21808, 'امتداد یک مکان', 'جمعه 11 دی 1405')?.artist, 'بهارک کشانی');
  assert.equal(rules.knownArtist([darz], 21808, 'امتداد یک مکان', 'جمعه 18 دی 1405'), null);
});
