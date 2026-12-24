// Visiting hours, closed days and source links (run: npx tsx scripts/test-hours.ts).
import assert from 'node:assert';
import fs from 'node:fs';
import { mock } from 'node:test';
import { getCuratedRoadRoutes } from '../src/utils/roadLayout';
import { GALLERY_HOURS } from '../src/data/corrections';
import { stripSourceLinks } from '../src/data/sourceLinks';
import { applyDataCorrections, isShownInTehran } from '../src/utils/dataCorrections';
import { dedupeGalleries } from '../src/utils/dedupeGalleries';
import { isClosedToday, openStatus, scheduleLines, todayHoursText, verifiedHours } from '../src/utils/galleryHours';

// Thursday 3 Dey 1405 (24 Dec 2026). Tehran is UTC+3:30.
const at = (iso: string) => new Date(`${iso}+03:30`);
const thu = at('2026-12-24T17:00:00');

assert.equal(openStatus(193, false, thu).text, 'امروز باز است، تا ساعت ۲۰');
assert.equal(openStatus(193, false, at('2026-12-24T09:00:00')).text, 'امروز از ۱۶ باز می‌شود');
assert.equal(openStatus(193, false, at('2026-12-26T17:00:00')).state, 'closed'); // Saturday
assert.equal(openStatus(193, false, at('2026-12-26T17:00:00')).text, 'الان بسته است. بازدید بعدی: فردا از ۱۶');
assert.equal(openStatus(443, false, at('2026-12-25T21:00:00')).text, 'الان بسته است. بازدید بعدی: دوشنبه از ۱۴'); // skips Sat, Sun
assert.equal(openStatus(497, false, at('2026-12-25T15:30:00')).state, 'later'); // Friday opens at 16
assert.equal(isClosedToday(193, at('2026-12-26T01:00:00')), true); // Tehran day, not UTC
assert.equal(todayHoursText(301, at('2026-12-25T12:00:00')), '15:00 - 20:00');
assert.equal(openStatus(1001, false, thu).text, 'تأیید نشده');
assert.equal(openStatus(752, false, thu).state, 'unverified'); // closed day not announced
assert.equal(verifiedHours(193, at('2027-03-01T12:00:00')), null); // older than 60 days
assert.deepEqual(scheduleLines(GALLERY_HOURS[497]), ['یکشنبه تا پنجشنبه: ۱۵ تا ۲۰', 'جمعه: ۱۶ تا ۲۰', 'تعطیل: شنبه']);
assert.doesNotMatch(JSON.stringify([openStatus(443, true, thu), scheduleLines(GALLERY_HOURS[28], true)]), /[\u0600-\u06FF]/);

const raw = JSON.parse(fs.readFileSync('src/data/galleries.json', 'utf8'));
assert.deepEqual(scheduleLines(GALLERY_HOURS[752]), ['ساعت: ۱۶ تا ۲۰']);

// No ready-made road route stops at a gallery that is closed today.
for (const day of ['2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28']) {
  mock.timers.enable({ apis: ['Date'], now: at(`${day}T12:00:00`).getTime() });
  const all = dedupeGalleries(applyDataCorrections(Array.isArray(raw) ? raw : raw.galleries)).filter(isShownInTehran);
  for (const travel of ['driving', 'walking'] as const) {
    for (const mode of ['openings-only', 'all-active'] as const) {
      const stops = getCuratedRoadRoutes(all, travel, mode).flatMap((r) => r.galleryIds);
      assert.deepEqual(stops.filter((id) => isClosedToday(id)), [], `${day} ${travel} ${mode}`);
    }
  }
  mock.timers.reset();
}

// Every listed id is a gallery visitors can actually see (twins: one of the two).
const shown = dedupeGalleries(applyDataCorrections(Array.isArray(raw) ? raw : raw.galleries)).filter(isShownInTehran);
const ids = new Set(shown.map((g) => g.id));
const missing = Object.keys(GALLERY_HOURS).map(Number).filter((id) => id !== 470 && id !== 549225 && !ids.has(id)); // 549225 is only in the live data
assert.deepEqual(missing, [], 'hours listed for ids that are not shown');

// No link to the source site reaches visitors.
const links = (g: any) => [g.website, g.instagram, g.sourceUrl, g.activeExhibition?.url, ...(g.exhibitions || []).map((e: any) => e.url)].filter(Boolean).join(' ');
const leak = shown.filter((g) => /galleryinfo/i.test(links(g)));
assert.equal(leak.length, 0, `source links left on ${leak.length} galleries`);
assert.equal(stripSourceLinks({ instagram: 'https://instagram.com/galleryinfo.ir', website: 'https://example.com' } as any).hasOwnProperty('instagram'), false);
assert.doesNotMatch(fs.readFileSync('index.html', 'utf8') + fs.readFileSync('public/manifest.json', 'utf8'), /galleryinfo/i);
console.log('test-hours: all passed');
