/**
 * Topic filter of the gallery list: which topic a medium label belongs to, which show answers a
 * topic, and that a finished show or the main show's poster never leaks into a filtered card.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countTopics, currentShows, hasUnknownTopic, showForTopic, topicsOfMedium, withShow } from '../src/utils/topicFilter';
import type { Exhibition, Gallery } from '../src/types/gallery';

test('labels map to the agreed topics', () => {
  assert.deepEqual(topicsOfMedium('نقاشی'), ['painting']);
  assert.deepEqual(topicsOfMedium('نقاشی معاصر'), ['painting']);
  assert.deepEqual(topicsOfMedium('نقاشی و طراحی'), ['painting', 'drawing']);
  assert.deepEqual(topicsOfMedium('چاپ دستی و طراحی'), ['drawing', 'print']);
  assert.deepEqual(topicsOfMedium('مجسمه‌سازی و حجم'), ['sculpture']);
  assert.deepEqual(topicsOfMedium('سرامیک و حجم'), ['sculpture']);
  assert.deepEqual(topicsOfMedium('عکاسی'), ['photo']);
  for (const other of ['نامشخص', 'نقاشی‌خط', 'خوشنویسی و نقاشی‌خط', 'چیدمان (اینستالیشن)', 'هنر الیاف و بافت', 'تصویرسازی', '']) {
    assert.deepEqual(topicsOfMedium(other), ['other'], other);
  }
});

const show = (eventId: number, medium: string, extra: Partial<Exhibition> = {}): Exhibition =>
  ({ eventId, title: `show ${eventId}`, medium, openingDate: 'جمعه 27 آذر 1499', closingDate: '22 دی 1499', fullDateRange: '27 آذر 1499 تا 22 دی 1499', ...extra }) as Exhibition;
const ended = show(3, 'عکاسی', { closingDate: '8 مهر 1400', fullDateRange: '1 مهر 1400 تا 8 مهر 1400' });
const painting = show(1, 'نقاشی', { poster: 'a.jpg' });
const photo = show(2, 'عکاسی');
const gallery = { id: 1, posterImage: 'a.jpg', activeExhibition: painting, exhibitions: [painting, photo] } as unknown as Gallery;

test('a topic is answered by a show that is still on', () => {
  assert.equal(showForTopic(gallery, 'photo', 'all-active'), photo);
  assert.equal(showForTopic(gallery, 'painting', 'all-active'), painting);
  assert.equal(showForTopic(gallery, 'print', 'all-active'), null);
  const old = { id: 2, activeExhibition: ended, exhibitions: [ended] } as unknown as Gallery;
  assert.equal(showForTopic(old, 'photo', 'all'), null);
  assert.equal(currentShows(old, 'all').length, 0);
});

test('a gallery counts once per topic, and unknown is noticed', () => {
  const unknown = { id: 3, activeExhibition: show(4, ''), exhibitions: [] } as unknown as Gallery;
  const counts = countTopics([gallery, unknown], 'all-active');
  assert.equal(counts.painting, 1);
  assert.equal(counts.photo, 1);
  assert.equal(counts.other, 1);
  assert.equal(hasUnknownTopic(unknown, 'all-active'), true);
  assert.equal(hasUnknownTopic(gallery, 'all-active'), false);
});

test("the main show's poster does not appear on another show", () => {
  assert.equal(withShow(gallery, painting), gallery);
  const filtered = withShow(gallery, photo);
  assert.equal(filtered.activeExhibition, photo);
  assert.equal(filtered.posterImage, undefined);
});
