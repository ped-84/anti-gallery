import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NOW_CHOICE, visitDate, startMinutes, visitDayLabel, trafficFor } from '../src/utils/visit';
import { setAsideReason } from '../src/utils/routeEligibility';
import { tehranClock } from '../src/utils/galleryHours';

const thursday = new Date('2026-12-31T16:30:00+03:30'); // 10 Dey 1405
const gallery = (openingDate: string, closingDate = '22 دی 1405') =>
  ({ id: 900001, activeExhibition: { openingDate, closingDate, fullDateRange: '' }, exhibitions: [] }) as any;

test('the chosen day and hour are read in Tehran', () => {
  assert.equal(visitDate(NOW_CHOICE, thursday).getTime(), thursday.getTime());
  const friday = visitDate({ day: 1, hour: 16 }, thursday);
  assert.equal(friday.toISOString(), '2027-01-01T12:30:00.000Z');
  assert.equal(tehranClock(visitDate({ day: 0, hour: 11 }, new Date('2026-12-31T00:10:00+03:30'))).minutes, 11 * 60);
});

test('start time: chosen hour, else now within gallery hours, else 16:00', () => {
  assert.equal(startMinutes({ day: 3, hour: 18 }, thursday), 18 * 60);
  assert.equal(startMinutes(NOW_CHOICE, thursday), 16 * 60 + 30);
  assert.equal(startMinutes({ day: 1, hour: null }, thursday), 16 * 60);
  assert.equal(startMinutes(NOW_CHOICE, new Date('2026-12-31T23:00:00+03:30')), 16 * 60);
});

test('a show opening tomorrow is left out today and taken for Friday', () => {
  const g = gallery('جمعه ۱۱ دی');
  assert.equal(setAsideReason(g, thursday), 'not-yet-open');
  assert.equal(setAsideReason(g, visitDate({ day: 1, hour: null }, thursday)), null);
});

test('a show ending today is over on a later day', () => {
  const g = gallery('جمعه ۴ دی', '10 دی 1405');
  assert.equal(setAsideReason(g, thursday), null);
  assert.equal(setAsideReason(g, visitDate({ day: 2, hour: null }, thursday)), 'show-ended');
});

test('day labels', () => {
  assert.equal(visitDayLabel(0, false, thursday), 'امروز، پنجشنبه ۱۰ دی');
  assert.equal(visitDayLabel(1, false, thursday), 'فردا، جمعه ۱۱ دی');
  assert.equal(visitDayLabel(2, false, thursday), 'شنبه ۱۲ دی');
});

test('the traffic setting follows the planned time', () => {
  assert.equal(trafficFor(NOW_CHOICE, thursday), 'peak');
  assert.equal(trafficFor({ day: 1, hour: null }, thursday), 'weekend'); // Friday
  assert.equal(trafficFor({ day: 2, hour: 12 }, thursday), 'normal');
  assert.equal(trafficFor({ day: 2, hour: 17 }, thursday), 'peak');
});
