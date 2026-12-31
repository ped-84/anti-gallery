import test from 'node:test';
import assert from 'node:assert/strict';
import { closingShow } from '../src/utils/topicFilter';
import { getExhibitionStatus, getTodayPersianScore } from '../src/utils/persianUtils';
import type { Exhibition, Gallery } from '../src/types/gallery';

const thursday = new Date('2026-12-31T11:00:00+03:30'); // 10 Dey 1405
const show = (closingDate: string, openingDate = 'جمعه 4 دی 1405') =>
  ({ eventId: closingDate, title: 't', artist: 'a', openingDate, closingDate, fullDateRange: '' }) as unknown as Exhibition;
const gallery = (...shows: Exhibition[]) =>
  ({ id: 1, activeExhibition: shows[0], exhibitions: shows }) as unknown as Gallery;

test('«رو به پایان» is the last five days, today included', () => {
  assert.ok(closingShow(gallery(show('10 دی 1405')), thursday));
  assert.ok(closingShow(gallery(show('14 دی 1405')), thursday));
  assert.equal(closingShow(gallery(show('15 دی 1405')), thursday), null);
  assert.equal(closingShow(gallery(show('9 دی 1405')), thursday), null);
});

test('the five days run across the end of a Persian month', () => {
  const lateDey = new Date('2027-01-18T11:00:00+03:30'); // 28 Dey 1405
  assert.ok(closingShow(gallery(show('2 بهمن 1405', 'جمعه 18 دی 1405')), lateDey));
});

test('an announced show is not ending, and the soonest ending show is the one shown', () => {
  assert.equal(closingShow(gallery(show('13 دی 1405', 'جمعه 11 دی 1405')), thursday), null);
  const two = gallery(show('14 دی 1405'), show('11 دی 1405'));
  assert.equal(closingShow(two, thursday)?.closingDate, '11 دی 1405');
});

test('a show of the latest openings says it is ending once it is in its last days', () => {
  // The card badge reads the real clock, so the dates are built from today.
  const persian = (offset: number) => {
    const score = getTodayPersianScore(new Date(Date.now() + offset * 86_400_000));
    const months = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
    return `${score % 100} ${months[Math.floor(score / 100) % 100 - 1]} ${Math.floor(score / 10000)}`;
  };
  const opened = persian(-2);
  const batch = getTodayPersianScore(new Date(Date.now() - 2 * 86_400_000));
  assert.equal(getExhibitionStatus(show(persian(2), opened), batch).badgeType, 'closing-soon');
  assert.equal(getExhibitionStatus(show(persian(0), opened), batch).badgeType, 'closing-today');
  assert.equal(getExhibitionStatus(show(persian(20), opened), batch).badgeType, 'opening');
  assert.equal(getExhibitionStatus(show(persian(2), persian(0)), batch).badgeType, 'opening');
});
