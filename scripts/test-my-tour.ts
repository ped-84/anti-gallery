/**
 * «گشت من» regression test (run by qa/gate.sh): `npx tsx scripts/test-my-tour.ts`.
 * Escape 11 Dey 1405: picking a ready tour silently replaced the visitor's own tour for good.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readMyTour, readTourSource, sourceAfterEdit, writeMyTour, writeTourSource, type MyTour } from '../src/utils/myTour';
import { expireSavedTour, saveTour, TOUR_TTL_MS } from '../src/utils/tourExpiry';

const memory = new Map<string, string>();
const store = { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => void memory.set(k, v), removeItem: (k: string) => void memory.delete(k) };

const mine: MyTour = { ids: [1, 2, 3], start: 2, end: null, anyway: [3], order: [2, 1, 3], mode: 'walking', round: true };
writeMyTour(store, mine);
writeTourSource(store, 'ready');
assert.deepEqual(readMyTour(store), mine);
assert.equal(readTourSource(store), 'ready');
// (source before, stops in my tour, stops after the edit)
assert.equal(sourceAfterEdit('ready', 3, 4), 'ready', 'adding to a ready tour keeps my tour');
assert.equal(sourceAfterEdit('ready', 3, 2), 'ready', 'trimming it too');
assert.equal(sourceAfterEdit('ready', 3, 0), 'fresh', 'clearing it starts over');
assert.equal(sourceAfterEdit('fresh', 3, 1), 'fresh', 'one stray add must not replace my tour');
assert.equal(sourceAfterEdit('fresh', 3, 2), 'mine', 'a new tour of two is mine');
assert.equal(sourceAfterEdit('ready', 0, 4), 'mine', 'with no tour of my own, editing makes one');
assert.equal(sourceAfterEdit('mine', 3, 0), 'mine', 'clearing my own tour removes it');

saveTour(store, [9], 1000);
expireSavedTour(store, 1000 + TOUR_TTL_MS + 1);
assert.deepEqual(readMyTour(store).ids, [], 'my tour expires with the saved tour');
assert.equal(readTourSource(store), 'mine');

const app = readFileSync('src/App.tsx', 'utf-8');
assert.equal((app.match(/setTourSource\('ready'\)/g) || []).length, 3, 'ready tour, road map and shared link must all borrow');
// The same array twice does not re-run the route effect and leaves its skip flag behind.
assert.doesNotMatch(app, /setSelectedGalleryIds\(tour\.galleryIds\)/, 'a ready tour must pass a new array');
assert.match(app, /onClick=\{restoreMyTour\}/, 'the «گشت من» button must exist');

console.log('test-my-tour: ok');
