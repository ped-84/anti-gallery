/**
 * Map layout regression test (run by qa/gate.sh): `npx tsx scripts/test-map-layout.ts`.
 * Escape 22 Azar 1405: on desktop the map card had min-h 420px inside a 400px overflow-hidden wrapper,
 * so the bottom 20px (the legend) was cut off. Rule: at every breakpoint the card's minimum height
 * must not exceed its wrapper's height.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync('src/App.tsx', 'utf-8');
const map = readFileSync('src/components/InteractiveMap.tsx', 'utf-8');

const px = (re: RegExp, s: string) => {
  const m = s.match(re);
  return m ? Number(m[1]) : null;
};

// Wrapper: the div just before {(isMapActive && ...) ? <Suspense><InteractiveMap
const idx = app.indexOf('<InteractiveMap');
assert.ok(idx > 0, 'InteractiveMap usage not found');
const before = app.slice(Math.max(0, idx - 1500), idx);
const wrapperLine = [...before.matchAll(/<div className="([^"]*h-\[\d+px\][^"]*overflow-hidden[^"]*)">/g)].pop();
assert.ok(wrapperLine, 'map wrapper not found');
const wrapper = wrapperLine[1];

// Card: root element of InteractiveMap, the first `clay-card relative w-full h-full` class string
const cardLine = map.match(/className="(clay-card relative w-full h-full[^"]*)"/);
assert.ok(cardLine, 'map card not found');
const card = cardLine[1];

const BP = { base: '', sm: 'sm:', lg: 'lg:' } as const;
const eff = (cls: string, prop: 'h' | 'min-h', bp: keyof typeof BP) => {
  // cascade: lg overrides sm overrides base
  const order: (keyof typeof BP)[] = bp === 'lg' ? ['lg', 'sm', 'base'] : bp === 'sm' ? ['sm', 'base'] : ['base'];
  for (const b of order) {
    const m = cls.match(new RegExp(`(?:^|\\s)${BP[b]}${prop}-(?:\\[(\\d+)px\\]|(0))(?=\\s|$)`));
    if (m) return m[1] ? Number(m[1]) : 0;
  }
  return null;
};

let failed = 0;
for (const bp of ['base', 'sm', 'lg'] as const) {
  const h = eff(wrapper, 'h', bp);
  const minH = eff(card, 'min-h', bp);
  try {
    assert.ok(h !== null, `no wrapper height at ${bp}`);
    assert.ok(minH === null || minH <= h!, `map card min-height ${minH}px is taller than wrapper ${h}px at ${bp}: the bottom is clipped`);
    console.log(`✔ map card fits its wrapper at ${bp} (${minH ?? 'auto'} <= ${h})`);
  } catch (e) {
    failed++;
    console.error(`✘ ${(e as Error).message}`);
  }
}
if (failed) process.exit(1);
console.log('\nAll map layout tests passed.');
