import assert from 'node:assert/strict';
import { test } from 'node:test';
import { POPUP_SNOOZE_MS, popupAllowed, scrolledEnough } from '../src/utils/instagramPopup';

test('a new visitor may see the card; one who went to Instagram never again', () => {
  assert.equal(popupAllowed(null, 0), true);
  assert.equal(popupAllowed('followed', Number.MAX_SAFE_INTEGER), false);
  assert.equal(popupAllowed('not-a-time', 0), true);
});

test('closing it keeps it away for 30 days', () => {
  const closed = String(1_000_000);
  assert.equal(popupAllowed(closed, 1_000_000 + POPUP_SNOOZE_MS - 1), false);
  assert.equal(popupAllowed(closed, 1_000_000 + POPUP_SNOOZE_MS), true);
});

test('it waits for a real scroll and 30% of the page, and skips very short screens', () => {
  assert.equal(scrolledEnough(0, 812, 1500), false);
  assert.equal(scrolledEnough(150, 812, 2500), true);
  assert.equal(scrolledEnough(900, 812, 8000), false);
  assert.equal(scrolledEnough(1600, 812, 8000), true);
  assert.equal(scrolledEnough(300, 548, 2000), true);
  assert.equal(scrolledEnough(3200, 390, 5000), false);
});
