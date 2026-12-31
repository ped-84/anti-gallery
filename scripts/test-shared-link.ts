/**
 * Shared-link tests (run by qa/gate.sh): `npx tsx scripts/test-shared-link.ts`.
 * Escape 3 Dey 1405: opening `?g=<one id>` with a saved 3-stop tour kept the old route on screen.
 * The browser side of these journeys is scripts/e2e-links.py.
 */
import assert from 'node:assert/strict';
import { readGalleryParam, findLinkedGallery, isRouteForSelection, withFreshStops } from '../src/utils/sharedLinks';
import type { Gallery } from '../src/types/gallery';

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

const g = (id: number, siblings: number[] = []) =>
  ({ id, siblingSpaces: siblings.map((s) => ({ id: s })) }) as unknown as Gallery;

check('a late route for the old tour is not shown after the selection changed', () => {
  assert.equal(isRouteForSelection([193, 752, 28], [193]), false);
  assert.equal(isRouteForSelection([193, 752], [24, 443]), false);
  assert.equal(isRouteForSelection([193, 752], []), false);
});
check('a route for the current stops is shown, in any order', () => {
  assert.equal(isRouteForSelection([28, 193, 752], [193, 752, 28]), true);
});
check('a stop that arrived with the server list does not discard the finished route', () => {
  const known = new Set([193, 752]);
  assert.equal(isRouteForSelection([193, 752], [193, 752, 999001], known), true);
  assert.equal(isRouteForSelection([193, 752], [193, 999001], known), false);
  assert.equal(isRouteForSelection([193, 752], [], known), false);
});
check('?gallery= takes digits only', () => {
  assert.equal(readGalleryParam('?gallery=193&utm_source=gal_193'), 193);
  for (const bad of ['', '?gallery=', '?gallery=abc', '?gallery=1e3', '?gallery=-5', '?gallery=1234567890', '?g=193']) {
    assert.equal(readGalleryParam(bad), null, bad);
  }
});
check('a gallery is found by its own id or a sibling space id', () => {
  const list = [g(193, [470]), g(24)];
  assert.equal(findLinkedGallery(list, 24)?.id, 24);
  assert.equal(findLinkedGallery(list, 470)?.id, 193);
  assert.equal(findLinkedGallery(list, 999), null);
});
check('route stops take the data of a newer list, keeping their order', () => {
  const route = { orderedGalleries: [g(24), g(193)], totalDurationMin: 10 };
  const fresh = [g(193), g(24), g(28)];
  const next = withFreshStops(route, fresh);
  assert.equal(next.orderedGalleries[0], fresh[1]);
  assert.equal(next.orderedGalleries[1], fresh[0]);
  assert.equal(next.totalDurationMin, 10);
});
check('a route that is already fresh or has an unlisted stop is returned as is', () => {
  const list = [g(24), g(193)];
  const route = { orderedGalleries: [list[0], list[1]] };
  assert.equal(withFreshStops(route, list), route);
  const gone = { orderedGalleries: [list[0], g(999)] };
  assert.equal(withFreshStops(gone, list), gone);
});

if (failed) process.exit(1);
