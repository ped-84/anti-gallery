/**
 * Top search box regression test (run by qa/gate.sh): `npx tsx scripts/test-search-box.ts`.
 * Escape 11 Dey 1405: the placeholder was cut on phones and the first letter of «عنوان» looked like a stray hamza.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync('src/App.tsx', 'utf-8');
const placeholder = app.match(/: '(جستجو[^']*)'/);
assert.ok(placeholder, 'Persian search placeholder not found');
assert.doesNotMatch(placeholder[1], /مثلاً|\(/, 'no example in the search placeholder');
// About 193px at 14px; the box gives 208px at a 320px screen.
assert.ok(placeholder[1].length <= 32, 'placeholder too long for a 320px screen');
// The room for «پاک کردن» is reserved only while there is text.
assert.match(app, /searchQuery \? 'pe-16' : 'pe-4'/, 'empty search box must not reserve room for the clear button');

console.log('test-search-box: ok');
