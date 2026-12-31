/**
 * Data audit: checks every record the way a visitor would see it and lists what is wrong.
 * It runs the same clean-up the app runs (corrections, dedupe, address formatting, English names),
 * so it reports what is still wrong AFTER the app's fixes, not raw scraper noise.
 *
 *   npx tsx scripts/audit-data.ts                       # src/data/galleries.json
 *   npx tsx scripts/audit-data.ts --url https://artgasht.com/api/galleries
 *   npx tsx scripts/audit-data.ts --file data.json --json report.json --md report.md
 *
 * Exit code is 0 unless --strict is given and there are errors.
 * Levels: error = a visitor sees something wrong; warn = probably wrong, check by hand; info = to know.
 */
import fs from 'node:fs';
import { Gallery, Exhibition } from '../src/types/gallery';
import { applyDataCorrections, isTypeNotArtist } from '../src/utils/dataCorrections';
import { dedupeGalleries } from '../src/utils/dedupeGalleries';
import { formatGalleryAddress, getGalleryDisplayName, isExhibitionExpired, NEIGHBORHOOD_FA_MAP } from '../src/utils/persianUtils';
import { formatGalleryAddressEn, getExhibitionTitleEn, transliteratePersianToLatin } from '../src/utils/englishUtils';
import { GALLERY_NAME_EN_BY_ID, GALLERY_ADDRESS_EN_BY_ID, ARTIST_NAME_EN_MAP } from '../src/data/translationsEn';
import { isShownInTehran } from '../src/utils/dataCorrections';

type Level = 'error' | 'warn' | 'info';
interface Finding { level: Level; check: string; where: string; detail: string }

const args = process.argv.slice(2);
const arg = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

async function load(): Promise<Gallery[]> {
  const url = arg('--url');
  if (url) {
    const r = await fetch(url, { headers: { 'User-Agent': 'artgasht-audit' } });
    if (!r.ok) throw new Error(`GET ${url} → ${r.status}`);
    return r.json();
  }
  return JSON.parse(fs.readFileSync(arg('--file') || 'src/data/galleries.json', 'utf-8'));
}

const AREAS = new Set(Object.values(NEIGHBORHOOD_FA_MAP).slice(0, 7));
const TEHRAN = { latMin: 35.55, latMax: 35.85, lngMin: 51.1, lngMax: 51.65 };
const normTitle = (s?: string) =>
  (s || '')
    .replace(/[يى]/g, 'ی').replace(/ك/g, 'ک')
    .replace(/[ً-ٰٟ‌‏‎]/g, '')
    .replace(/[\s!؟?.،,:«»"'()\-]/g, '')
    .toLowerCase();
const latin = (s: string) => s.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
const distM = (a: Gallery, b: Gallery) => {
  const R = 6371000, dLat = ((b.lat - a.lat) * Math.PI) / 180, dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
};
/** «16:00 الی 20:00», «۱۶ - ۲۰» → [[16, 20]] */
function hourRanges(raw?: string): [number, number][] {
  const s = latin(raw || '').replace(/(\d{1,2}:\d{2}):\d{2}/g, '$1');
  const out: [number, number][] = [];
  const re = /(?<![\d:])(\d{1,2})(?::(\d{2}))?\s*(?:الی|تا|-|–|—|to)\s*(\d{1,2})(?::(\d{2}))?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) out.push([Number(m[1]) + Number(m[2] || 0) / 60, Number(m[3]) + Number(m[4] || 0) / 60]);
  return out;
}
const FA = /[\u0600-\u06FF]/;
const latinOk = (s?: string) => Boolean(s && s.trim() && !FA.test(s));
const normArtist = (s: string) => s.replace(/[ي]/g, 'ی').replace(/[ك]/g, 'ک').replace(/\u200c/g, ' ').trim();
const ARTISTS = new Set(Object.keys(ARTIST_NAME_EN_MAP).map(normArtist));

async function main() {
  const raw = await load();
  const findings: Finding[] = [];
  const add = (level: Level, check: string, where: string, detail: string) => findings.push({ level, check, where, detail });

  const shown = dedupeGalleries(applyDataCorrections(raw.filter((g) => !(g as any).deleted)))
    .filter(isShownInTehran);
  const live = (g: Gallery) => (g.exhibitions || []).filter((e) => !e.isExpired && !isExhibitionExpired(e));

  for (const g of shown) {
    const name = getGalleryDisplayName(g);
    const where = `${name} (#${g.id})`;
    const shows = live(g);
    const addr = formatGalleryAddress(g.addressFa || g.address);
    const addrEn = formatGalleryAddressEn(g);

    // --- gallery
    // a name that is only a number (once «پروژه ۰۰۹۸۲۱») reads like an internal code
    if (!name || /^پروژه\s*[\d۰-۹]+/.test(name) || /^[\d۰-۹\s]{5,}$/.test(name.replace(/^(گالری|نگارخانه)\s*/, '').replace(/\(.*\)/, '').trim()))
      add('error', 'نام', where, `نام گالری شبیه کد است: «${name}»`);
    if (/[يك]/.test(g.nameFa || '')) add('info', 'حروف عربی', where, `ی/ک عربی در نام: «${g.nameFa}»`);
    if (!g.lat || !g.lng || g.lat < TEHRAN.latMin || g.lat > TEHRAN.latMax || g.lng < TEHRAN.lngMin || g.lng > TEHRAN.lngMax)
      add('error', 'مختصات', where, `مختصات بیرون از تهران: ${g.lat}, ${g.lng}`);
    else if (String(g.lat).split('.')[1]?.length <= 3 || String(g.lng).split('.')[1]?.length <= 3)
      add('warn', 'مختصات', where, `مختصات گرد شده (احتمالاً حدسی): ${g.lat}, ${g.lng}`);
    if (!addr) add('error', 'آدرس', where, 'آدرس خالی');
    if (/(\+98|0\d{2})[\s-]?\d{3,4}[\s-]?\d{3,4}|\d{7,}|روزهای تعطیل|ساعات کار|https?:|www\.|@|^آدرس|نشانی:/.test(latin(addr)))
      add('error', 'آدرس', where, `متن اضافه در آدرس: «${addr}»`);
    if (/\d{7,}|@|https?:/.test(addrEn)) add('error', 'آدرس انگلیسی', where, `متن اضافه: «${addrEn}»`);
    if (shows.length && !latinOk(g.addressEn) && !GALLERY_ADDRESS_EN_BY_ID[g.id])
      add('warn', 'ترجمه انگلیسی', where, `آدرس انگلیسی با حرف‌نویسی خودکار ساخته شده: «${addrEn}»`);
    if (g.neighborhoodFa && !AREAS.has(g.neighborhoodFa)) add('error', 'محله', where, `برچسب محله خارج از ۷ محدوده: «${g.neighborhoodFa}»`);
    if (!latinOk(g.nameEn) && !GALLERY_NAME_EN_BY_ID[g.id] && !latinOk(g.name))
      add('warn', 'ترجمه انگلیسی', where, 'نام انگلیسی با حرف‌نویسی خودکار ساخته شده');

    // --- shows on now
    for (const e of shows) {
      const ew = `${where} › «${e.title}»`;
      // A group show has no single artist to name; a solo show without one is a gap visitors see.
      const groupShow = !e.artist && /گروهی/.test(`${e.type || ''} ${e.title || ''}`);
      if (!e.artist || isTypeNotArtist(e.artist)) add(groupShow ? 'info' : shows.length ? 'error' : 'warn', 'هنرمند', ew, `نام هنرمند نیست («${e.artist || ''}»)؛ پوستر را ببین`);
      if (/[يك]/.test(`${e.title}${e.artist}`)) add('info', 'حروف عربی', ew, 'ی/ک عربی در عنوان یا نام هنرمند');
      const h = hourRanges(e.openingHours || g.hoursFa || g.hours);
      if (!h.length) add('error', 'ساعت', ew, `ساعت بازدید خوانا نیست: «${e.openingHours || g.hoursFa || ''}»`);
      for (const [a, b] of h) {
        if (b <= a) add('error', 'ساعت', ew, `ساعت پایان قبل از شروع: ${a} تا ${b}`);
        else if (a < 9 || b > 22) add('warn', 'ساعت', ew, `ساعت غیرعادی ${a} تا ${b}؛ با منبع چک شود`);
      }
      const gh = hourRanges(g.hoursFa);
      if (gh.length && h.length && (gh[0][0] !== h[0][0] || gh[0][1] !== h[0][1]))
        add('info', 'ساعت', ew, `ساعت گالری (${g.hoursFa}) با ساعت نمایشگاه (${e.openingHours}) فرق دارد`);
      if (!e.fullDateRange) add('error', 'تاریخ', ew, 'بازهٔ برگزاری ندارد');
      if (!e.poster && !g.posterImage) add('warn', 'پوستر', ew, 'پوستر ندارد');
      const tEn = getExhibitionTitleEn(e);
      if (FA.test(tEn) || (!latinOk(e.titleEn) && tEn === transliteratePersianToLatin((e.title || '').trim())))
        add('warn', 'ترجمه انگلیسی', ew, `عنوان انگلیسی حرف‌نویسی خودکار است: «${tEn}»`);
      const faArtists = (e.artist || '').replace(/^گردآوری:\s*/, '').split(/[،,\/]+/).map(normArtist).filter(Boolean);
      const enSlots = (e.artistEn || '').split(/\s*,\s*/);
      const sourceEnOk = latinOk(e.artistEn) && !enSlots.some((x) => !x.trim());
      if (!sourceEnOk && !isTypeNotArtist(e.artist)) {
        const machine = faArtists.filter((a, i) => !(enSlots[i] || '').trim() && !ARTISTS.has(a));
        if (machine.length) add('warn', 'ترجمه انگلیسی', ew, `نام انگلیسی این هنرمندان حرف‌نویسی خودکار است: ${machine.slice(0, 6).join('، ')}${machine.length > 6 ? '…' : ''}`);
      }
    }
  }

  // --- the same show under two galleries that the app did NOT merge
  const byShow = new Map<string, { g: Gallery; e: Exhibition }[]>();
  for (const g of shown) for (const e of live(g)) {
    const k = normTitle(e.title);
    if (k.length < 3) continue;
    byShow.set(k, [...(byShow.get(k) || []), { g, e }]);
  }
  for (const list of byShow.values()) {
    const gals = [...new Map(list.map((x) => [x.g.id, x])).values()];
    if (gals.length < 2) continue;
    const far = distM(gals[0].g, gals[1].g);
    const names = gals.map((x) => `${getGalleryDisplayName(x.g)} (#${x.g.id})`).join(' و ');
    add(far < 1000 ? 'error' : 'warn', 'تکراری', `«${list[0].e.title}»`,
      far < 1000 ? `زیر دو گالری نزدیک به هم آمده: ${names}` : `در دو مکان دور (${Math.round(far / 1000)} کیلومتر): ${names}؛ اگر نمایشگاه دومکانه است درست است`);
  }

  // --- near-identical galleries (same building) that look like one place
  for (let i = 0; i < shown.length; i++) for (let j = i + 1; j < shown.length; j++) {
    const a = shown[i], b = shown[j];
    if (distM(a, b) < 25 && normTitle(getGalleryDisplayName(a)).replace(/گالری|نگارخانه/g, '') === normTitle(getGalleryDisplayName(b)).replace(/گالری|نگارخانه/g, ''))
      add('warn', 'تکراری', `${getGalleryDisplayName(a)}`, `دو رکورد هم‌نام در یک ساختمان: #${a.id} و #${b.id}`);
  }

  const counts = { error: 0, warn: 0, info: 0 } as Record<Level, number>;
  findings.forEach((f) => counts[f.level]++);
  const order: Level[] = ['error', 'warn', 'info'];
  findings.sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level) || a.check.localeCompare(b.check, 'fa'));

  const label = { error: '🔴 خطا', warn: '🟠 بررسی شود', info: '⚪ اطلاع' };
  const md = [
    `## آدیت داده — ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`,
    '',
    `${shown.length} گالری تهران، ${shown.reduce((n, g) => n + live(g).length, 0)} نمایشگاه جاری. ` +
      `خطا: **${counts.error}** · بررسی: **${counts.warn}** · اطلاع: ${counts.info}`,
    '',
    ...order.flatMap((lvl) => {
      const rows = findings.filter((f) => f.level === lvl);
      if (!rows.length || (lvl === 'info' && !args.includes('--info'))) return [];
      return [`### ${label[lvl]} (${rows.length})`, '', '| بخش | کجا | مشکل |', '|---|---|---|',
        ...rows.map((f) => `| ${f.check} | ${f.where.replace(/\|/g, '/')} | ${f.detail.replace(/\|/g, '/')} |`), ''];
    })
  ].join('\n');

  if (arg('--json')) fs.writeFileSync(arg('--json')!, JSON.stringify({ counts, findings }, null, 2));
  if (arg('--md')) fs.writeFileSync(arg('--md')!, md);
  console.log(md);
  if (args.includes('--strict') && counts.error > 0) process.exit(1);
}

main().catch((e) => {
  console.error('audit-data failed:', e.message);
  process.exit(2);
});
