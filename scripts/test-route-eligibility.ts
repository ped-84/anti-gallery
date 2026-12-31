/**
 * Which selected galleries go into a route (run by qa/gate.sh).
 * Rule (Pedram, 10 Dey 1405): only a gallery that is open today and has a current show; the others
 * are listed with a reason, and «با این حال در مسیر بگذار» brings one back.
 */
import assert from 'node:assert/strict';
import { setAsideReason, splitForRoute } from '../src/utils/routeEligibility';
import { GALLERY_HOURS } from '../src/data/corrections';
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

const show = (end: string) => ({ eventId: 1, title: 'x', artist: '', closingDate: end, fullDateRange: '' });
const current = show('29 اسفند 1499');
const ended = show('1 فروردین 1400');
const g = (id: number, extra: Partial<Gallery> = {}) => ({ id, exhibitions: [], ...extra }) as unknown as Gallery;

// A verified gallery with a weekly closed day, and a date inside the 60-day validity on that day.
const [closedId, hours] = Object.entries(GALLERY_HOURS).find(([, h]) => !h.closedDayUnknown && h.week.includes(null))!;
const closedDay = hours.week.indexOf(null); // Saturday = 0
const onDay = (day: number) => {
  const d = new Date(`${hours.checked}T12:00:00+03:30`);
  while ((d.getUTCDay() + 1) % 7 !== day) d.setUTCDate(d.getUTCDate() + 1);
  return d;
};
const openDay = hours.week.findIndex((w) => w !== null);

check('a current show goes into the route', () => {
  assert.equal(setAsideReason(g(1, { activeExhibition: current } as Partial<Gallery>)), null);
});
check('a show that opens later is set aside as not-yet-open', () => {
  const next = { ...current, openingDate: 'جمعه 1 اسفند 1499' };
  assert.equal(setAsideReason(g(1, { activeExhibition: next } as Partial<Gallery>)), 'not-yet-open');
  assert.equal(setAsideReason(g(1, { activeExhibition: { ...current, openingDate: 'جمعه 1 فروردین 1400' } } as unknown as Partial<Gallery>)), null);
});
check('the previous show still counts on the days before the next one opens', () => {
  const next = { ...current, eventId: 2, openingDate: 'جمعه 1 اسفند 1499' };
  const running = { ...current, openingDate: 'جمعه 1 فروردین 1400' };
  assert.equal(setAsideReason(g(1, { activeExhibition: next, exhibitions: [next, running] } as unknown as Partial<Gallery>)), null);
});
check('a finished show is set aside as show-ended', () => {
  assert.equal(setAsideReason(g(1, { activeExhibition: ended } as Partial<Gallery>)), 'show-ended');
  assert.equal(setAsideReason(g(1, { exhibitions: [ended] } as unknown as Partial<Gallery>)), 'show-ended');
});
check('no recorded show is set aside as no-show', () => {
  assert.equal(setAsideReason(g(1)), 'no-show');
});
check('a card that shows the first listed show as current counts it', () => {
  assert.equal(setAsideReason(g(1, { exhibitions: [current] } as unknown as Partial<Gallery>)), null);
});
check('a current show in a sister hall keeps the venue in the route', () => {
  const venue = g(1, { siblingSpaces: [g(2, { activeExhibition: current } as Partial<Gallery>)] } as unknown as Partial<Gallery>);
  assert.equal(setAsideReason(venue), null);
});
check('closed today wins over the show, only on the closed day', () => {
  const x = g(Number(closedId), { activeExhibition: current } as Partial<Gallery>);
  assert.equal(setAsideReason(x, onDay(closedDay)), 'closed-today');
  assert.equal(setAsideReason(x, onDay(openDay)), null);
});
check('order is kept and a gallery the visitor brought back is in the route', () => {
  const list = [g(1, { activeExhibition: current } as Partial<Gallery>), g(2), g(3)];
  const r = splitForRoute(list, new Set([3]));
  assert.deepEqual(r.route.map((x) => x.id), [1, 3]);
  assert.deepEqual(r.aside.map((x) => [x.gallery.id, x.reason]), [[2, 'no-show']]);
});

if (failed) process.exit(1);
console.log('all route eligibility checks passed');
