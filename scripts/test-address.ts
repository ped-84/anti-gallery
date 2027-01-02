// Address clean-up must never change a number (run: npx tsx scripts/test-address.ts).
import assert from 'node:assert';
import fs from 'node:fs';
import { formatGalleryAddress } from '../src/utils/persianUtils';

assert.equal(formatGalleryAddress('تهران، خیابان سئول، پلاک ۴۰'), 'تهران، خیابان سئول، پلاک ۴۰');
assert.equal(formatGalleryAddress('تهران، خیابان سنایی، پلاک ۱۸، طبقه ۱۲'), 'تهران، خیابان سنایی، پلاک ۱۸، طبقه ۱۲');
assert.equal(formatGalleryAddress('تهران، کوچه ٢٥، واحد ۱٫۵'), 'تهران، کوچه ٢٥، واحد ۱٫۵');
// a number glued to a word still gets its space
assert.equal(formatGalleryAddress('تهران، شماره١٤٨'), 'تهران، شماره ١٤٨');
assert.equal(formatGalleryAddress('تهران، پلاک۵۰ طبقه4'), 'تهران، پلاک ۵۰ طبقه 4');

// no address in the shipped data loses a number
const numbers = (s: string) => s.match(/[0-9۰-۹٠-٩]+/g) || [];
const raw: any = JSON.parse(fs.readFileSync('src/data/galleries.json', 'utf8'));
for (const g of Array.isArray(raw) ? raw : raw.galleries) {
  const source = g.addressFa || g.address || '';
  const known = new Set(numbers(source));
  for (const n of numbers(formatGalleryAddress(source))) assert.ok(known.has(n), `#${g.id}: ${n} is not a number of «${source}»`);
}
console.log('address formatting: ok');
