/**
 * Phone navigation regression test (run by qa/gate.sh): `npx tsx scripts/test-mobile-nav.ts`.
 * Escape 11 Dey 1405: `overflow-x-hidden` on the app root made it a scroll container, so the sticky
 * header and the «فهرست / نقشه و مسیر» tabs scrolled away and the map could not be reached from the route list.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync('src/App.tsx', 'utf-8');
const dropdown = readFileSync('src/components/ClayDropdown.tsx', 'utf-8');

// 1. The app root must not become a scroll container, or every `sticky` inside it stops working.
const root = app.match(/<div dir=\{dir\} className="([^"]*min-h-screen[^"]*)">/);
assert.ok(root, 'app root not found');
assert.doesNotMatch(root[1], /\boverflow(-[xy])?-(hidden|auto|scroll)\b/, 'app root must clip, not scroll/hide');

// 2. The map tab brings the map into view, not only switches the tab.
assert.match(app, /onClick=\{showMapTab\}/, 'map tab must call showMapTab');
assert.match(app, /getElementById\('map-section'\)\?\.scrollIntoView/, 'showMapTab must scroll to the map');

// 3. Scroll targets and keyboard focus stay clear of the sticky bars, and coming back to the list keeps the place.
const css = readFileSync('src/index.css', 'utf-8');
assert.match(css, /\.scroll-under-bars \{ scroll-margin-top: var\(--under-bars\); \}/, 'scroll targets need room under the sticky bars');
assert.doesNotMatch(css, /^\s*(html|:root)[^{]*\{[^}]*scroll-padding/m, 'scroll-padding on html makes focusing a sticky button scroll the page');
assert.match(app, /onClick=\{showListTab\}/, 'list tab must restore the place in the list');
for (const id of ['map-section', 'route-summary-section']) assert.ok(app.includes(`id="${id}"`), `${id} not found`);

// 4. The route panel dropdowns (size="sm") stay readable and tappable: 15px text, 44px high.
const small = dropdown.match(/isSmall\s*\?\s*'(min-w-[^']*)'/);
assert.ok(small, 'small trigger classes not found');
assert.match(small[1], /\btext-md\b/, 'small dropdown text must be 15px (text-md)');
assert.match(small[1], /min-h-\[44px\]/, 'small dropdown must be at least 44px high');

// 5. The route column is taller than the screen: pinning it would hide its end until the whole list is scrolled.
const column = app.match(/id="route-summary-section"\s+className=\{`([^`]*)/);
assert.doesNotMatch(column![1], /\bsticky\b/, 'route column must not be sticky');

console.log('test-mobile-nav: ok');
