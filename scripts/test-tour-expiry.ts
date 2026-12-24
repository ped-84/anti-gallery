import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expireSavedTour, saveTour, TOUR_TTL_MS } from '../src/utils/tourExpiry';

const memory = () => {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k)
  };
};
const IDS = 'gallerygardi_selected_ids';
const day = 24 * 60 * 60 * 1000;

test('a tour stays for 6 days and is gone after', () => {
  const s = memory();
  saveTour(s, [1, 2], 1000);
  s.setItem('gallerygardi_start_id', '1');
  expireSavedTour(s, 1000 + TOUR_TTL_MS);
  assert.equal(s.getItem(IDS), '[1,2]');
  expireSavedTour(s, 1001 + TOUR_TTL_MS);
  assert.equal(s.getItem(IDS), null);
  assert.equal(s.getItem('gallerygardi_start_id'), null);
});

test('visiting does not restart the 6 days; changing the tour does', () => {
  const s = memory();
  saveTour(s, [1], 1000);
  saveTour(s, [1], 1000 + 5 * day);
  expireSavedTour(s, 1000 + 7 * day);
  assert.equal(s.getItem(IDS), null);
  saveTour(s, [1], 1000);
  saveTour(s, [1, 2], 1000 + 5 * day);
  expireSavedTour(s, 1000 + 7 * day);
  assert.equal(s.getItem(IDS), '[1,2]');
});

test('a tour saved before this rule is kept and starts counting', () => {
  const s = memory();
  s.setItem(IDS, '[3]');
  expireSavedTour(s, 5000);
  assert.equal(s.getItem(IDS), '[3]');
  expireSavedTour(s, 5000 + 7 * day);
  assert.equal(s.getItem(IDS), null);
});
