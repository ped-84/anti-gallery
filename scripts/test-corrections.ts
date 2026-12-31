/** Hand-checked data corrections (run by qa/gate.sh): `npx tsx scripts/test-corrections.ts`. */
import assert from 'node:assert/strict';
import raw from '../src/data/galleries.json';
import { applyDataCorrections } from '../src/utils/dataCorrections';
import type { Gallery } from '../src/types/gallery';
import { GALLERY_HOURS } from '../src/data/corrections';

// 3 Dey 1405: the feed spells the artist of «تروما» as «همید فاتح».
const shown = JSON.stringify(applyDataCorrections(raw as unknown as Gallery[]));
assert.ok(!shown.includes('همید'), '«همید» is still shown to visitors');
console.log('✔ the artist of «تروما» is shown as «حمید فاتح»');

// 4 Dey 1405: opening hours and addresses that differed from the galleries' own material.
const ex = (eventId: number, openingHours: string) => ({ eventId, openingHours, artist: 'x', isExpired: false });
const gallery = (id: number, show: any) =>
  ({ id, city: 'Tehran', addressFa: 'قدیم', address: 'قدیم', lat: 1, lng: 2, exhibitions: [show], activeExhibition: show }) as unknown as Gallery;
const [vista, artchive, inja, ended] = applyDataCorrections([
  gallery(41, ex(21773, '16 الی 19')),
  gallery(1033, ex(-840249, '16 الی 20')),
  gallery(405, ex(-303970, '16 الی 20')),
  gallery(405, { ...ex(-303970, '16 الی 20'), isExpired: true }),
]);
assert.equal(vista.activeExhibition?.openingHours, '16 الی 20');
assert.equal(vista.exhibitions?.[0].openingHours, '16 الی 20');
assert.ok(artchive.addressFa!.includes('بن‌بست فرخنده') && artchive.address === artchive.addressFa);
assert.ok(inja.addressFa!.includes('نگارستان') && inja.lat === 35.6945, 'the venue of the current show is used');
assert.ok(!('venue' in (inja.activeExhibition as object)), 'venue is not copied onto the show');
assert.equal(ended.addressFa, 'قدیم', 'an ended show does not move the gallery');
console.log('✔ opening hours, addresses and the show venue are corrected');

// 10 Dey 1405: links that lead nowhere are not offered; «مَرتون» gets the name on its poster.
const [dead, marton] = applyDataCorrections([
  { ...gallery(1008, ex(1, '16 الی 20')), instagram: 'https://www.instagram.com/mirana.artcenter/' } as Gallery,
  gallery(177, { ...ex(21798, '13 الی 20'), artist: '' }),
]);
assert.equal(dead.instagram, '');
assert.equal(marton.activeExhibition?.artist, 'سارا گلستانی');
console.log('✔ dead Instagram links are dropped and the missing artist is filled');

// 10 Dey 1405: the posters of the 11 Dey openings differ from the feed.
const [ev, shirin, shirin2] = applyDataCorrections([
  gallery(443, { ...ex(21808, '14 الی 19'), title: 'امتداد یک مکان' }),
  gallery(18, ex(21806, '11 الی 19')),
  gallery(35, ex(21807, '11 الی 19')),
]);
assert.equal(ev.activeExhibition?.title, 'امتداد یک امکان');
const [evSeed] = applyDataCorrections([gallery(443, { ...ex(-217446, '16 الی 20'), title: 'امتداد یک مکان' })]);
assert.equal(evSeed.activeExhibition?.title, 'امتداد یک امکان');
assert.equal(shirin.activeExhibition?.openingHours, '16 الی 20');
assert.equal(shirin2.activeExhibition?.openingHours, '16 الی 20');
assert.deepEqual(GALLERY_HOURS[35]?.week, GALLERY_HOURS[18].week);
console.log('✔ the 11 Dey posters: title of the Ev show, Friday hours of both Shirin spaces');
