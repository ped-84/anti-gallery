/**
 * Shared-link tests (run by qa/gate.sh): `npx tsx scripts/test-shared-link.ts`.
 * Escape 3 Dey 1405: opening `?g=<one id>` with a saved 3-stop tour kept the old route on screen.
 * The browser side of these journeys is scripts/e2e-links.py.
 */
import assert from 'node:assert/strict';
import { readGalleryParam, findLinkedGallery, isRouteForSelection } from '../src/utils/sharedLinks';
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

if (failed) process.exit(1);
