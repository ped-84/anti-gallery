import { test } from 'node:test';
import assert from 'node:assert/strict';
import { latestOpeningScore, isNotYetOpen } from '../src/utils/persianUtils';
import { currentShows } from '../src/utils/topicFilter';
import { dedupeGalleries } from '../src/utils/dedupeGalleries';

const at = (iso: string) => new Date(`${iso}T12:00:00+03:30`);
const dates = ['جمعه ۴ دی', 'جمعه ۱۱ دی', 'جمعه ۱۸ دی', 'جمعه ۱۸ دی'];

test('next week\'s announcement does not take «این هفته» over', () => {
  assert.equal(latestOpeningScore(dates, at('2027-01-01')), 14051011); // Friday 11 Dey
  assert.equal(latestOpeningScore(dates, at('2027-01-02')), 14051011); // Saturday: last night's stays
  assert.equal(latestOpeningScore(dates, at('2027-01-06')), 14051018); // Wednesday: the coming Friday
  assert.equal(latestOpeningScore(dates.slice(0, 2), at('2026-12-28')), 14051004); // Monday 7 Dey
  assert.equal(latestOpeningScore([], at('2027-01-01')), 0);
  assert.equal(latestOpeningScore(dates.slice(0, 3), at('2027-01-06')), 14051011); // one lone early announcement waits
});

test('an announced show is not «on now»', () => {
  const next = { eventId: 2, title: 'بدون عنوان', openingDate: 'جمعه 29 اسفند 1499', closingDate: '29 اسفند 1499', fullDateRange: '' } as any;
  const running = { ...next, eventId: 1, openingDate: 'جمعه 1 فروردین 1400' };
  assert.equal(isNotYetOpen(next), true);
  assert.equal(isNotYetOpen(running), false);
  const gallery = { id: 1, name: 'آزمون', lat: 35, lng: 51, activeExhibition: running, exhibitions: [running, next] } as any;
  assert.deepEqual(currentShows(gallery, 'all-active' as any).map((s) => s.eventId), [1]);
  const [merged] = dedupeGalleries([gallery]);
  assert.equal(merged.activeExhibition?.eventId, 1, 'the same title announced must not replace the running show');
  assert.equal(merged.exhibitions?.length, 2);
});
