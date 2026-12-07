/**
 * گالری‌اینفو بلوک «نشانی» صفحه‌ی هر گالری را یک‌جا می‌دهد:
 *   «تهران، خیابان … پلاک ۱۸ 02188324828 روزهای تعطیل: شنبه‌ها ساعات کار: ۱۲ - ۲۰ http://… info@… مسیریابی»
 * اسکرپر قدیمی همه‌ی این بلوک را در addressFa می‌ریخت، تلفن را خالی و ساعت را «۱۶ تا ۲۰» (ساختگی) می‌گذاشت.
 * این ماژول بلوک را به نشانی، تلفن، روزهای تعطیل، ساعت کار، وب‌سایت و ایمیل جدا می‌کند.
 *
 * نسخه‌ی CommonJS همین منطق برای اسکرپر: scripts/gallery-contact.cjs
 * (scripts/test-gallery-contact.ts در CI یکسان بودن خروجی دو نسخه را چک می‌کند).
 */
import type { Gallery } from '../types/gallery';
import { parsePersianDateToScore, getTodayPersianScore } from './persianUtils';

export interface ParsedGalleryContact {
  address: string;
  phones: string[];
  closedDays: string;
  hours: string;
  website: string;
  email: string;
}

const CLOSED_RE = /روزهای?\s*تعطیل\s*:/;
const HOURS_RE = /ساعات?\s*کار\s*:/;
const PHONE_TOKEN_RE = /^\+?[0-9۰-۹٠-٩][0-9۰-۹٠-٩-]{6,}$/;

function digitCount(s: string): number {
  return (s.match(/[0-9۰-۹٠-٩]/g) || []).length;
}

/** آیا متن، بلوک کامل گالری‌اینفو (نشانی + تماس + ساعت) است؟ */
export function looksLikeContactBlob(raw: string | null | undefined): boolean {
  if (!raw) return false;
  return CLOSED_RE.test(raw) || HOURS_RE.test(raw);
}

export function parseGalleryContactBlob(raw: string): ParsedGalleryContact {
  const text = String(raw || '').replace(/\s+/g, ' ').trim();
  const out: ParsedGalleryContact = { address: text, phones: [], closedDays: '', hours: '', website: '', email: '' };
  if (!looksLikeContactBlob(text)) return out;

  const firstMarker = Math.min(
    ...[CLOSED_RE, HOURS_RE, /https?:\/\//, /\bwww\./i, /mailto:/i, /[\w.+-]+@[\w-]+\.[\w.-]+/]
      .map((re) => {
        const m = re.exec(text);
        return m ? m.index : text.length;
      })
  );
  let head = text.slice(0, firstMarker).trim();
  const tail = text.slice(firstMarker);

  // تلفن‌ها انتهای بخش نشانی‌اند؛ از آخر جدا می‌شوند (هر توکن دست‌کم ۷ رقم).
  // «021-8882 5322» و «021 2621 5788» و «+90 212 252 1852» شماره‌های چندتکه‌اند.
  const phones: string[] = [];
  for (let guard = 0; guard < 8; guard++) {
    const multi = head.match(/(?:^|\s)((?:\+\d{1,3}\s)?0?\d{2,4}[\s-]\d{3,4}(?:\s\d{3,4}){1,2})$/);
    if (multi && digitCount(multi[1]) >= 8) {
      phones.unshift(multi[1].trim());
      head = head.slice(0, head.length - multi[0].length).trim();
      continue;
    }
    const parts = head.split(' ');
    const last = parts[parts.length - 1] || '';
    if (PHONE_TOKEN_RE.test(last) && digitCount(last) >= 7) {
      phones.unshift(last);
      parts.pop();
      head = parts.join(' ').trim();
      continue;
    }
    break;
  }
  out.address = head.replace(/[،,\s]+$/, '').trim();
  out.phones = phones;

  const closed = tail.match(/روزهای?\s*تعطیل\s*:\s*(.*?)(?=\s*ساعات?\s*کار\s*:|\s*https?:\/\/|\s*\bwww\.|\s*mailto:|\s*[\w.+-]+@|$)/i);
  if (closed) {
    const v = closed[1].replace(/^[\s\-–.]+|[\s\-–.]+$/g, '').trim();
    out.closedDays = v;
  }

  const hours = tail.match(/ساعات?\s*کار\s*:\s*([0-9۰-۹٠-٩:\s\-–تاالیو]+?)(?=\s*https?:\/\/|\s*\bwww\.|\s*mailto:|\s*[\w.+-]+@|\s*مسیریابی|$)/i);
  if (hours) out.hours = hours[1].trim().replace(/[\s\-–]+$/, '');

  const web = tail.match(/(https?:\/\/[^\s]+|\bwww\.[^\s]+)/i);
  // «http://www.» خالی (بدون دامنه) در داده‌ی گالری‌اینفو زیاد است
  if (web && /[a-z0-9-]+\.[a-z]{2,}/i.test(web[1].replace(/^https?:\/\//i, '').replace(/^www\./i, ''))) {
    out.website = /^https?:/i.test(web[1]) ? web[1] : `http://${web[1]}`;
  }

  const email = tail.replace(/mailto:/gi, ' ').match(/[\w.+-]+@[\w-]+\.[\w.-]+/);
  if (email) out.email = email[0].replace(/[.]+$/, '');

  return out;
}

const FA_WEEKDAYS: { name: string; jsDay: number }[] = [
  // «یکشنبه» و «پنجشنبه» … «شنبه» را در خود دارند؛ ترتیب مهم است: اول نام‌های بلندتر.
  { name: 'چهارشنبه', jsDay: 3 },
  { name: 'پنجشنبه', jsDay: 4 },
  { name: 'دوشنبه', jsDay: 1 },
  { name: 'یکشنبه', jsDay: 0 },
  { name: 'سه‌شنبه', jsDay: 2 },
  { name: 'جمعه', jsDay: 5 },
  { name: 'شنبه', jsDay: 6 }
];

export interface ClosedDaysInfo {
  /** روزهای هفته‌ی جاوااسکریپت (۰ یکشنبه … ۶ شنبه) */
  days: number[];
  /** «به جز گشایش‌ها»، «غیر افتتاحیه»… یعنی شاید باز باشد؛ هشدار قطعی نده */
  hasException: boolean;
  /** «ندارد» */
  none: boolean;
}

export function parseClosedDays(raw: string | null | undefined): ClosedDaysInfo {
  const info: ClosedDaysInfo = { days: [], hasException: false, none: false };
  if (!raw) return info;
  let s = raw
    .replace(/‌/g, '')
    .replace(/ي/g, 'ی')
    .replace(/\s+/g, '');
  if (/ندارد/.test(s)) {
    info.none = true;
    return info;
  }
  info.hasException = /(بهجز|بجز|غیر|مگر)/.test(s);
  for (const d of FA_WEEKDAYS) {
    const key = d.name.replace(/‌/g, '');
    if (s.includes(key)) {
      info.days.push(d.jsDay);
      s = s.split(key).join('|');
    }
  }
  info.days.sort((a, b) => a - b);
  return info;
}

/** روز هفته‌ی امروز در تهران (۰ یکشنبه … ۶ شنبه) */
export function tehranWeekday(now: Date = new Date()): number {
  try {
    const w = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'Asia/Tehran' }).format(now);
    return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(w);
  } catch {
    return now.getDay();
  }
}

/**
 * امروز این گالری طبق «روزهای تعطیل» بسته است؟
 * 'closed' قطعی، 'maybe' وقتی استثنا دارد (مثلاً «جمعه‌ها به جز گشایش‌ها»)، null یعنی هشداری نیست.
 */
export function closedTodayStatus(closedDaysFa: string | null | undefined, now: Date = new Date()): 'closed' | 'maybe' | null {
  const info = parseClosedDays(closedDaysFa);
  if (info.none || info.days.length === 0) return null;
  if (!info.days.includes(tehranWeekday(now))) return null;
  return info.hasException ? 'maybe' : 'closed';
}

/** افتتاحیه‌ی نمایشگاه امروز است؟ (تاریخ جلالی تهران) */
export function isOpeningToday(openingDate: string | null | undefined): boolean {
  if (!openingDate) return false;
  const score = parsePersianDateToScore(openingDate);
  return score > 0 && score === getTodayPersianScore();
}

const PLACEHOLDER_HOURS = new Set(['۱۶:۰۰ تا ۲۰:۰۰', '۱۶ - ۲۰', '۱۶ الی ۲۰', '16:00 تا 20:00', '']);

function cleanArtist(artist: string | undefined): string | undefined {
  if (!artist) return artist;
  const a = artist.replace(/[\/\\]+\s*$/, '').trim();
  // گاهی منبع خط «نوع نمایشگاه» را در جای هنرمند می‌گذارد
  if (/^نمایشگاه(\s|$)/.test(a)) return '';
  return a;
}

/**
 * یک رکورد گالری را تمیز می‌کند (بدون تغییر رکورد ورودی؛ اگر چیزی عوض نشد همان شیء برمی‌گردد):
 * نشانیِ آلوده به تلفن و ساعت جدا می‌شود، ساعت ساختگی با ساعت واقعی صفحه‌ی گالری عوض می‌شود،
 * هنرمندِ «نمایشگاه انفرادی…» خالی می‌شود.
 */
export function normalizeGalleryRecord<T extends Gallery>(g: T): T {
  let next: T = g;
  const rawAddr = g.addressFa || g.address || '';
  if (looksLikeContactBlob(rawAddr)) {
    const p = parseGalleryContactBlob(rawAddr);
    next = {
      ...next,
      address: looksLikeContactBlob(g.address) ? p.address : g.address,
      addressFa: p.address,
      phone: (g.phone && g.phone !== '۰۲۱' ? g.phone : p.phones[0]) || g.phone || '',
      ...(p.hours && PLACEHOLDER_HOURS.has((g.hoursFa || g.hours || '').trim())
        ? { hours: p.hours, hoursFa: p.hours }
        : {}),
      ...(p.closedDays && !g.closedDaysFa ? { closedDaysFa: p.closedDays } : {}),
      ...(p.website && (!g.website || /galleryinfo\.ir/.test(g.website)) ? { website: p.website } : {}),
      ...(p.email && !g.email ? { email: p.email } : {})
    };
  }
  if (next.phone && /^\s*(021|۰۲۱)\s*$/.test(next.phone)) next = { ...next, phone: '' };
  // شماره‌ی ۸ رقمی تهران بدون پیش‌شماره: با ۰۲۱ از هر جا (و از خارج با +۹۸۲۱) قابل شماره‌گیری می‌شود
  if (next.phone && /^[2-9]\d{7}$/.test(next.phone.trim()) && (next.cityFa === 'تهران' || next.city?.toLowerCase() === 'tehran')) {
    next = { ...next, phone: `021${next.phone.trim()}` };
  }
  const fixEx = <E extends { artist?: string; type?: string } | null | undefined>(ex: E): E => {
    if (!ex || !ex.artist) return ex;
    const a = cleanArtist(ex.artist);
    if (a === ex.artist) return ex;
    return { ...ex, artist: a } as E;
  };
  const ae = fixEx(next.activeExhibition);
  if (ae !== next.activeExhibition) next = { ...next, activeExhibition: ae };
  if (next.exhibitions?.some((e) => cleanArtist(e.artist) !== e.artist)) {
    next = { ...next, exhibitions: next.exhibitions.map((e) => fixEx(e)) };
  }
  return next;
}
