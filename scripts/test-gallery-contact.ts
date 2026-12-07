/**
 * CI: نسخه‌ی TS (کلاینت) و CJS (اسکرپر) تجزیه‌ی بلوک نشانی گالری‌اینفو باید یکسان باشند،
 * و چند نمونه‌ی واقعی باید درست جدا شوند. اجرا: npx tsx scripts/test-gallery-contact.ts
 */
import { createRequire } from 'module';
import fs from 'fs';
import { parseGalleryContactBlob, parseClosedDays, normalizeGalleryRecord } from '../src/utils/galleryContact';

const require = createRequire(import.meta.url);
const cjs = require('./gallery-contact.cjs');

let failures = 0;
function expect(cond: boolean, msg: string) {
  if (!cond) {
    failures++;
    console.error('FAIL:', msg);
  }
}

const samples: [string, Partial<ReturnType<typeof parseGalleryContactBlob>>][] = [
  [
    'تهران، خیابان سنایی، خیابان شاهین (خدری)، پلاک ۱۸، طبقه ی اول 02188324828 روزهای تعطیل: شنبه‌ها و یکشنبه‌ها ساعات کار: ۱۲ - ۲۰ http://ogallery.net/ info@ogallery.net',
    { address: 'تهران، خیابان سنایی، خیابان شاهین (خدری)، پلاک ۱۸، طبقه ی اول', hours: '۱۲ - ۲۰', closedDays: 'شنبه‌ها و یکشنبه‌ها', website: 'http://ogallery.net/', email: 'info@ogallery.net' }
  ],
  [
    'تهران، بلوارنلسون ماندلا(جردن) خیابان گلفام پلاک50 طبقه4 واحد7 22019863 22059209 روزهای تعطیل: سه‌شنبه ساعات کار: ۱۷ - ۲۱ http://www.whitelinegallery.com info@whitelinegallery.com',
    { address: 'تهران، بلوارنلسون ماندلا(جردن) خیابان گلفام پلاک50 طبقه4 واحد7', hours: '۱۷ - ۲۱', closedDays: 'سه‌شنبه' }
  ],
  [
    'تهران، خیابان کریم خان زند. خیابان خردمند شمالی . کوچه اعرابی ۳ . پلاک ۵ . طبقه همکف و اول 021-8882 5322 روزهای تعطیل: شنبه‌ها، یکشنبه‌ها ساعات کار: ۱۴ - ۱۹ http://www.ev-artgallery.com info@ev-artgallery.com',
    { address: 'تهران، خیابان کریم خان زند. خیابان خردمند شمالی . کوچه اعرابی ۳ . پلاک ۵ . طبقه همکف و اول', phones: ['021-8882 5322'] }
  ],
  [
    'تهران، میدان هفت تیر، خیابان مفتح جنوبی، کوچه جار، پلاک ۲۴ 02188301040 روزهای تعطیل: - ساعات کار: ۱۷ - ۱۹ http://www. مسیریابی',
    { address: 'تهران، میدان هفت تیر، خیابان مفتح جنوبی، کوچه جار، پلاک ۲۴', closedDays: '', hours: '۱۷ - ۱۹', website: '' }
  ],
  ['تهران، خیابان ولیعصر، پلاک ۱۲', { address: 'تهران، خیابان ولیعصر، پلاک ۱۲', phones: [] }]
];

for (const [raw, want] of samples) {
  const got = parseGalleryContactBlob(raw);
  for (const [k, v] of Object.entries(want)) {
    expect(JSON.stringify((got as any)[k]) === JSON.stringify(v), `${k}: want ${JSON.stringify(v)} got ${JSON.stringify((got as any)[k])} for «${raw.slice(0, 40)}…»`);
  }
}

const days = parseClosedDays('شنبه‌ها و یکشنبه‌ها');
expect(JSON.stringify(days.days) === '[0,6]', 'یکشنبه + شنبه → [0,6]');
expect(parseClosedDays('پنجشنبه').days.join() === '4', 'پنجشنبه فقط ۴ (نه شنبه)');
expect(parseClosedDays('جمعه‌ها به جز گشایش‌ها').hasException, 'استثنای گشایش');
expect(parseClosedDays('روز تعطیل ندارد.').none, 'ندارد');

// Same output from both implementations on every real record
const data = JSON.parse(fs.readFileSync(new URL('../src/data/galleries.json', import.meta.url), 'utf-8'));
for (const g of data) {
  const raw = g.addressFa || g.address || '';
  const a = JSON.stringify(parseGalleryContactBlob(raw));
  const b = JSON.stringify(cjs.parseGalleryContactBlob(raw));
  expect(a === b, `TS/CJS mismatch for gallery ${g.id}`);
  const n = normalizeGalleryRecord(g);
  expect(!/روزهای?\s*تعطیل|ساعات?\s*کار\s*:/.test(n.addressFa || ''), `address still has contact block for gallery ${g.id}`);
}

if (failures) {
  console.error(`${failures} gallery-contact check(s) failed`);
  process.exit(1);
}
console.log('gallery-contact: OK');
