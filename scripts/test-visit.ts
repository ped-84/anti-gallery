import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NOW_CHOICE, visitDate, startMinutes, visitDayLabel, trafficFor, chooseVisit, effectiveDay, visitQuery, visitFromQuery, visitHourLabel, dayWhenOpen, chosenDate } from '../src/utils/visit';
import { setAsideReason } from '../src/utils/routeEligibility';
import { openingNight, getTodayPersianScore } from '../src/utils/persianUtils';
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

test('the chosen date stays when the tab is left open past midnight', () => {
  const late = new Date('2026-12-31T23:58:00+03:30');
  const friday = chooseVisit(1, null, late);
  const after = new Date('2027-01-01T00:08:00+03:30');
  assert.equal(effectiveDay(friday, late), 1);
  assert.equal(effectiveDay(friday, after), 0);
  assert.equal(visitDate(friday, after).getTime(), after.getTime());
});

test('a shared link carries the planned day and hour', () => {
  const choice = chooseVisit(1, 16, thursday);
  assert.equal(visitQuery(NOW_CHOICE, thursday), '');
  assert.equal(visitQuery(choice, thursday), '&day=2027-01-01&hour=16');
  assert.deepEqual(visitFromQuery('2027-01-01', '16', thursday), choice);
  assert.equal(visitFromQuery('2026-12-20', '16', thursday), null);
  assert.equal(visitFromQuery('2027-02-20', null, thursday), null);
});

test('«from now» is only said during gallery hours', () => {
  assert.equal(visitHourLabel(null, 0, false, thursday), 'از همین حالا');
  assert.equal(visitHourLabel(null, 0, false, new Date('2026-12-31T21:30:00+03:30')), 'از ساعت ۱۶');
});

test('a ready tour of tomorrow\'s openings moves the visit to tomorrow', () => {
  const stops = [gallery('جمعه 11 دی 1405')];
  assert.equal(effectiveDay(dayWhenOpen(stops, NOW_CHOICE, thursday), thursday), 1);
  assert.equal(dayWhenOpen([gallery('جمعه 4 دی 1405')], NOW_CHOICE, thursday), NOW_CHOICE);
  const night = openingNight(['جمعه 11 دی 1405', 'جمعه 11 دی 1405'], thursday);
  assert.equal(getTodayPersianScore(night), 14051011);
});

test('the chosen date is the same before and after midnight', () => {
  const choice = chooseVisit(3, null, new Date('2026-12-31T23:58:00+03:30'));
  assert.equal(chosenDate(choice), '2027-01-03');
  assert.equal(chosenDate(NOW_CHOICE), '');
});
