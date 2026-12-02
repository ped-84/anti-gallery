/**
 * Medium detection checks (run in CI): the server detector (scripts/medium-classifier.cjs) and the
 * client fallback (src/utils/persianUtils.ts) must agree, and must answer «نامشخص» instead of guessing.
 *   npx tsx scripts/test-medium.ts
 */
import { createRequire } from 'node:module';
import { classifyMediumFromText, getExhibitionMedium, MEDIUM_UNKNOWN } from '../src/utils/persianUtils';

const require = createRequire(import.meta.url);
const server = require('./medium-classifier.cjs');

const cases: Array<{ ex: { title?: string; titleEn?: string; type?: string; artist?: string }; want: string | null }> = [
  { ex: { title: 'نمایش سالانه نقاشی و مجسمه' }, want: 'نقاشی و مجسمه' },
  { ex: { title: 'جان اشیا', artist: 'نمایشگاه گروهی نقاشی/' }, want: 'نقاشی' },
  { ex: { title: 'گرداگرد ۳', type: 'نمایشگاه گروهی عکس' }, want: 'عکاسی' },
  { ex: { title: 'نقاشی‌خط‌های معاصر' }, want: 'نقاشی‌خط' },
  { ex: { title: 'Ceramic Garden' }, want: 'سرامیک و حجم' },
  { ex: { title: 'تیاب', artist: 'فرشته ستایش، فرشید داوودی' }, want: null }, // names never count
  { ex: { title: 'سفید برفی', artist: 'فاتک موسوی' }, want: null },
  { ex: { title: 'خط و ربط' }, want: null } // «خط» alone is not calligraphy
];

let failed = 0;
for (const { ex, want } of cases) {
  const s = server.classifyFromFields(ex);
  const c = classifyMediumFromText(ex.title, ex.artist, ex.type, ex.titleEn);
  if (s !== want || c !== want) {
    failed++;
    console.error(`✘ ${JSON.stringify(ex)} → server ${s}, client ${c}, want ${want}`);
  } else {
    console.log(`✔ ${ex.title} → ${want ?? '(none)'}`);
  }
}

if (getExhibitionMedium('سفید برفی', 'فاتک موسوی', 'نمایشگاه انفرادی', 999999) !== MEDIUM_UNKNOWN) {
  failed++;
  console.error('✘ unknown exhibition must be «نامشخص»');
}
if (getExhibitionMedium('x', '', '', 1, 'عکاسی') !== 'عکاسی') {
  failed++;
  console.error('✘ medium stored in data must win');
}
if (server.classifyFromStatement('این مجموعه شامل نقاشی‌های رنگ روغن روی بوم است') !== 'نقاشی') {
  failed++;
  console.error('✘ statement with painting technique');
}

if (failed) {
  console.error(`\n${failed} medium check(s) failed`);
  process.exit(1);
}
console.log('\nAll medium checks passed.');
