import mediumRules from '../data/mediumRules.json';
/**
 * Persian number and string conversion utilities
 */
export function toPersianDigits(input: number | string | null | undefined): string {
  if (input === null || input === undefined) return '';
  const str = String(input);
  const persianDigits = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
  return str.replace(/[0-9]/g, (w) => persianDigits[parseInt(w, 10)]);
}

/**
 * مسافت خوانا به فارسی: زیر یک کیلومتر به متر (گرد به ۱۰ متر)، بالاتر با یک رقم اعشار و ممیز فارسی.
 * مثال: 0.14 → «۱۴۰ متر»، 1.25 → «۱٫۳ کیلومتر»
 */
export function formatDistanceFa(km: number | null | undefined): string {
  if (km === null || km === undefined || !Number.isFinite(km)) return '';
  if (km < 1) return `${toPersianDigits(Math.max(10, Math.round((km * 1000) / 10) * 10))} متر`;
  const v = km >= 10 ? Math.round(km).toString() : km.toFixed(1).replace(/\.0$/, '');
  return `${toPersianDigits(v).replace('.', '٫')} کیلومتر`;
}

/**
 * ساعت کاری خوانا و یکدست: «16:۰۰ الی 20:۰۰» یا «۱۶ - ۲۰» → «۱۶ تا ۲۰»؛
 * دقیقه‌ی غیرصفر حفظ می‌شود («۱۰:۳۰ تا ۱۳ و ۱۵ تا ۱۹»). اگر قابل خواندن نبود، همان متن با ارقام فارسی.
 */
export function formatHoursFa(raw: string | null | undefined): string {
  if (!raw || !raw.trim()) return '';
  const latin = raw
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/(\d{1,2}:\d{2}):\d{2}/g, '$1');
  const re = /(?<![\d:])(\d{1,2})(?::(\d{2}))?\s*(?:الی|تا|-|–|—|to)\s*(\d{1,2})(?::(\d{2}))?/gi;
  const parts: string[] = [];
  const t = (h: string, m?: string) => (m && m !== '00' ? `${Number(h)}:${m}` : `${Number(h)}`);
  let m: RegExpExecArray | null;
  while ((m = re.exec(latin)) !== null) parts.push(`${t(m[1], m[2])} تا ${t(m[3], m[4])}`);
  return toPersianDigits(parts.length ? parts.join(' و ') : raw.trim());
}

/** مدت خوانا به فارسی: «۴۵ دقیقه»، «۱ ساعت و ۵ دقیقه»، «۲ ساعت» */
export function formatDurationFa(totalMinutes: number): string {
  const t = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(t / 60);
  const m = t % 60;
  if (!h) return `${toPersianDigits(m)} دقیقه`;
  return `${toPersianDigits(h)} ساعت${m ? ` و ${toPersianDigits(m)} دقیقه` : ''}`;
}

export type TrafficCondition = 'normal' | 'peak' | 'weekend';

export interface TrafficConfig {
  condition: TrafficCondition;
  label: string;
  shortLabel: string;
  multiplier: number;
  description: string;
}

export const TRAFFIC_MODELS: Record<TrafficCondition, TrafficConfig> = {
  normal: {
    condition: 'normal',
    label: 'ساعات عادی (روان)',
    shortLabel: 'عادی (روان)',
    multiplier: 1.0,
    description: 'ترافیک روان بین‌ساعتی بدون تاخیر نامتعارف'
  },
  peak: {
    condition: 'peak',
    label: 'اوج شلوغی عصر (۱۶ تا ۲۰:۳۰)',
    shortLabel: 'عصر (شلوغ)',
    multiplier: 1.55,
    description: 'همزمانی با ساعت اوج ترافیک و آرت‌گشت در معابر پرتردد تهران'
  },
  weekend: {
    condition: 'weekend',
    label: 'جمعه و روزهای تعطیل',
    shortLabel: 'جمعه و تعطیلات',
    multiplier: 1.2,
    description: 'ترافیک ملایم مناطق شمالی و مراکز فرهنگی در روزهای تعطیل'
  }
};

/**
 * Checks if a gallery address or coordinates fall inside Tehran's Central Traffic Zone
 * (محدوده طرح ترافیک مرکزی تهران: خیابان انقلاب، حافظ، کریم‌خان، مطهری، فردوسی، نوفل‌لوشاتو و ...)
 */
export function isInTehranTrafficZone(address: string = '', lat: number = 0, lng: number = 0): boolean {
  const text = address.toLowerCase();
  const keywords = [
    'karimkhan',
    'کریم‌خان',
    'کریمخان',
    'آبان',
    'aban',
    'خردمند',
    'kheradmand',
    'عضدی',
    'azodi',
    'انقلاب',
    'enghelab',
    'نوفل',
    'lolagar',
    'لولاگر',
    'فردوسی',
    'ferdowsi',
    'حافظ',
    'hafez',
    'طالقانی',
    'taleghani',
    'مطهری',
    'motahari',
    'لارستان',
    'larestan'
  ];

  for (const kw of keywords) {
    if (text.includes(kw)) return true;
  }

  // Bounding box for Tehran central traffic ring
  // approx Lat: 35.68 to 35.73, Lng: 51.39 to 51.44
  if (lat >= 35.68 && lat <= 35.73 && lng >= 51.39 && lng <= 51.44) {
    return true;
  }

  return false;
}

/**
 * Neighborhood Persian Mapping
 */
export const NEIGHBORHOOD_FA_MAP: Record<string, string> = {
  'Karimkhan & Center': 'کریم‌خان و مرکز',
  'Beheshti & Motahari': 'بهشتی و مطهری',
  'Downtown, Enghelab & Amirabad': 'مرکز، انقلاب و امیرآباد',
  'Vanak, Mirdamad & Zafar': 'ونک، میرداماد و ظفر',
  'Elahiyeh & Fereshteh': 'الهیه و فرشته',
  'North Tehran & Niavaran': 'نیاوران و شمال تهران',
  'West Tehran': 'غرب تهران',
  'Isfahan': 'اصفهان',
  'Shiraz': 'شیراز',
  // Backward compatibility aliases
  'Central & Vanak': 'بهشتی و مطهری',
  'Downtown & University': 'مرکز، انقلاب و امیرآباد',
  'Mirdamad & Zafar': 'ونک، میرداماد و ظفر',
  'Greater Tehran': 'تهران بزرگ'
};

export function getPersianNeighborhood(raw: string = ''): string {
  return NEIGHBORHOOD_FA_MAP[raw] || raw;
}

export const GALLERY_NAME_FA_MAP: Record<string, string> = {
  // English gallery names mapped to pure Persian
  'Negah Gallery': 'گالری نگاه',
  'Negah': 'گالری نگاه',
  'Soo Gallery': 'گالری سو',
  'Soo': 'گالری سو',
  'Delgosha Gallery': 'گالری دلگشا',
  'Delgosha': 'گالری دلگشا',
  'Asr Gallery': 'گالری عصر',
  'Asr': 'گالری عصر',
  'B Gallery': 'گالری بی (آجودانیه)',
  'B': 'گالری بی',
  'e1 Gallery': 'گالری ایوان',
  'e1': 'گالری ایوان',
  'Etemad 1 Gallery': 'گالری اعتماد ۱',
  'Etemad': 'گالری اعتماد',
  'Jaleh Art Gallery': 'گالری ژاله',
  'Jaleh': 'گالری ژاله',
  'Sharif Gallery': 'گالری شریف',
  'Sharif': 'گالری شریف',
  'Bavan Gallery': 'گالری باوان',
  'Bavan': 'گالری باوان',
  'Shirin Gallery': 'گالری شیرین (کریم‌خان)',
  'Shirin': 'گالری شیرین',
  'Aliha Gallery': 'نگارخانه علیها',
  'Aliha': 'نگارخانه علیها',
  'IranShahr Gallery': 'گالری ایرانشهر',
  'IranShahr': 'گالری ایرانشهر',
  'Sales Gallery': 'گالری ثالث',
  'Sales': 'گالری ثالث',
  'Bostan Gallery': 'گالری بوستان',
  'Bostan': 'گالری بوستان',
  'Shokouh Gallery': 'گالری شکوه',
  'Shokouh': 'گالری شکوه',
  'Art Center Gallery': 'گالری آرت سنتر',
  'Art Center': 'گالری آرت سنتر',
  'Arjang Gallery': 'گالری ارژنگ',
  'Arte Gallery': 'گالری آرته',
  'A Gallery': 'گالری آ',
  'Aaria Gallery': 'نگارخانه آریا',
  'Aria Gallery': 'نگارخانه آریا (ولیعصر)',
  'Atbin Gallery': 'گالری آتبین (ولیعصر)',
  'Hoor Gallery': 'نگارخانه هور (مطهری)',
  'Dastan': 'زیرزمین دستان (فِرشته)',
  '+2 Fereshteh (Sam Center)': 'گالری دستان +۲ (سام سنتر)',
  '2+ (Deh Vanak)': 'گالری ۲+ (ده ونک)',
  '009821 Projects': 'گالری ۰۰۹۸۲۱ پراجکتس (خردمند)',
  '۰۰۹۸۲۱ طبقه دوم Projects': 'گالری ۰۰۹۸۲۱ پراجکتس (طبقه دوم)',
  '1- Gallery': 'نگارخانه ۱- (خیابان لارستان)',
  '26 Gallery': 'گالری ۲۶ (فرمانیه)',
  '3 Platform': 'پلتفرم ۳',
  '4 Gallery': 'گالری ۴',
  '7Rang Gallery': 'گالری هفت‌رنگ',
  '8cube Gallery': 'گالری ایت‌کیوب',
  '۸۳ Gallery': 'گالری ۸۳',
  '32 Gallery': 'گالری ۳۲',
  'Aaran Projects': 'پروژه‌های آران (کوچه لولاگر)',
  'Ab/Anbar Gallery': 'گالری آب/انبار',
  'Aban Art House Gallery': 'خانه هنر آبان',
  'Abi Gallery': 'گالری آبی (دولت)',
  'Abolfazl Ali Gallery': 'نگارخانه ابوالفضل عالی',
  'Ace Gallery': 'گالری آس',
  'Adapa Gallery': 'گالری آداپا',
  'Afarinesh Gallery': 'نگارخانه آفرینش',
  'Afrand 2 Gallery': 'نگارخانه افرند (شعبه ۲)',
  'Ag Gallery': 'گالری ای‌جی (ولیعصر)',
  'Airin Gallery': 'گالری ایرین',
  'Aknoon Gallery': 'گالری اکنون',
  'Alef Room': 'اتاق الف',
  'Tehran Museum of Contemporary Art': 'موزه هنرهای معاصر تهران',
  'Bohran Gallery': 'گالری برهان',
  'CC Art Space': 'فضای هنری سی‌سی',
  'City Center Gallery': 'گالری سیتی سنتر',
  'Cyan Gallery': 'گالری سایان',
  'Didar Gallery': 'گالری دیدار',
  'Emrooz Gallery': 'گالری امروز',
  'Gozaar Gallery': 'گالری گذار',
  'Hounareh Gallery': 'گالری هناره',
  'Isfahan Museum of Contemporary Art': 'موزه هنرهای معاصر اصفهان',
  'Matn Gallery': 'گالری متن',
  'Matne Emrooz Gallery': 'گالری متن امروز',
  'Negahe no Gallery': 'گالری نگاه نو',
  'Negaresh Gallery': 'گالری نگارش',
  'Safavi Gallery': 'گالری صفوی',
  'Tamasha Gallery': 'گالری تماشا',
  'thur Gallery': 'گالری نور',
  'Ab Gallery': 'گالری آب',
  'Afdesta Gallery': 'گالری افدستا',
  'Beh Negar Gallery': 'گالری به‌نگار',
  'bidbon Gallery': 'گالری بیدبن',
  'Haan Gallery': 'گالری هان',
  'Haan Rahro Gallery': 'گالری راهرو هان',
  'Naranj Gallery': 'گالری نارنج',
  'Pirsook Gallery': 'گالری پیرسوک',
  'Sarvenaz Gallery': 'گالری سروناز',
  'Tar o Pood Gallery': 'گالری تار و پود',
  'The Shoors Gallery': 'گالری شورش',
  'Vesal Shirazi Gallery': 'گالری وصال شیرازی',
  'Zie Gallery': 'گالری زی',
  'Mirana Gallery': 'گالری میرانا (میرداماد)',
  'Iranian Artists Forum [Momayez] Gallery': 'خانه هنرمندان ایران (سالن ممیز)',
  // Persian variants and unparsed artifacts
  'گالری Negah': 'گالری نگاه',
  'گالری Soo': 'گالری سو',
  'گالری 1 گالری': 'گالری ایوان',
  'گالری ۱ گالری': 'گالری ایوان',
  'گالری ای‌وان': 'گالری ایوان',
  'ای‌وان': 'گالری ایوان',
  'ایوان': 'گالری ایوان',
  'گالری 32 گالری': 'گالری ۳۲',
  'گالری ۳۲ گالری': 'گالری ۳۲',
  'گالری B': 'گالری بی',
  'گالری B Gallery': 'گالری بی (آجودانیه)'
};

/**
 * Safely resolves the gallery display name in 100% Persian.
 * Guarantees no English words appear in gallery names.
 */
export function getGalleryDisplayName(gallery?: { nameFa?: string; name?: string } | null): string {
  if (!gallery) return '';
  const fa = (gallery.nameFa || '').trim();
  const en = (gallery.name || '').trim();

  // 1. Direct dictionary match for English name
  if (en && GALLERY_NAME_FA_MAP[en]) {
    return GALLERY_NAME_FA_MAP[en];
  }

  // 2. Direct dictionary match for Persian name or artifact
  if (fa && GALLERY_NAME_FA_MAP[fa]) {
    return GALLERY_NAME_FA_MAP[fa];
  }

  // 3. If fa contains English characters (e.g. "گالری Negah" or "e1"), try to map or clean it
  if (fa && /[a-zA-Z]/.test(fa)) {
    for (const [key, val] of Object.entries(GALLERY_NAME_FA_MAP)) {
      if (fa.toLowerCase().includes(key.toLowerCase())) {
        return val;
      }
    }
  }

  // 4. Valid pure Persian name
  if (fa && fa !== 'گالری' && fa !== 'نگارخانه') {
    return fa;
  }

  // 5. If en is already Persian
  if (en && /[\u0600-\u06FF]/.test(en)) {
    return en;
  }

  return 'گالری هنر';
}

/**
 * Clean and format artist names (trims trailing slashes, formats group exhibitions cleanly).
 */
export function formatArtistName(artist?: string | null): string {
  if (!artist) return '';
  let cleaned = artist.trim().replace(/[/\\]+$/, '').trim();
  if (cleaned === 'نمایشگاه گروهی' || cleaned.startsWith('نمایشگاه گروهی')) {
    return cleaned.replace(/^نمایشگاه گروهی(\s+نقاشی|\s+عکس|\s+مجسمه|\s+هنرهای تجسمی)?/g, 'گروهی از هنرمندان$1');
  }
  return cleaned;
}

const PERSIAN_MONTHS: Record<string, number> = {
  'فروردین': 1,
  'اردیبهشت': 2,
  'خرداد': 3,
  'تیر': 4,
  'مرداد': 5,
  'شهریور': 6,
  'مهر': 7,
  'آبان': 8,
  'آذر': 9,
  'دی': 10,
  'بهمن': 11,
  'اسفند': 12
};

/**
 * Parses Persian exhibition opening date into a numerical score (YYYYMMDD) for sorting and cycle detection.
 * Example: 'جمعه 8 آبان 1405' -> 14050808
 */
export function parsePersianDateToScore(dateStr: string = ''): number {
  if (!dateStr) return 0;
  const enStr = dateStr
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .trim();

  // Find 4-digit year like 1405 or 1404
  const yearMatch = enStr.match(/\b(14\d{2})\b/);
  const year = yearMatch ? parseInt(yearMatch[1], 10) : 1405;

  // Find month
  let month = 0;
  for (const [mName, mNum] of Object.entries(PERSIAN_MONTHS)) {
    if (enStr.includes(mName)) {
      month = mNum;
      break;
    }
  }

  // Find day
  const numbers = enStr.match(/\b(\d{1,2})\b/g);
  let day = 1;
  if (numbers) {
    for (const n of numbers) {
      const val = parseInt(n, 10);
      if (val >= 1 && val <= 31) {
        day = val;
        break;
      }
    }
  }

  return year * 10000 + month * 100 + day;
}

/**
 * Gets the current Jalali (Persian) date score (YYYYMMDD) for Tehran time zone.
 */
export function getTodayPersianScore(now: Date = new Date()): number {
  try {
    const parts = new Intl.DateTimeFormat('en-US-u-ca-persian', {
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      timeZone: 'Asia/Tehran'
    }).formatToParts(now);

    const y = parseInt(parts.find((p) => p.type === 'year')?.value || '1405', 10);
    const m = parseInt(parts.find((p) => p.type === 'month')?.value || '8', 10);
    const d = parseInt(parts.find((p) => p.type === 'day')?.value || '23', 10);
    return y * 10000 + m * 100 + d;
  } catch {
    return 14050823;
  }
}

/**
 * Jalali score (YYYYMMDD) of this Saturday in Tehran: the Iranian week runs Saturday to Friday.
 */
export function getCurrentWeekStartPersianScore(now: Date = new Date()): number {
  try {
    const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'Asia/Tehran' }).format(now);
    const idx = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'].indexOf(weekday);
    const saturday = new Date(now.getTime() - Math.max(0, idx) * 86400000);
    const parts = new Intl.DateTimeFormat('en-US-u-ca-persian', {
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      timeZone: 'Asia/Tehran'
    }).formatToParts(saturday);
    const y = parseInt(parts.find((p) => p.type === 'year')?.value || '0', 10);
    const m = parseInt(parts.find((p) => p.type === 'month')?.value || '0', 10);
    const d = parseInt(parts.find((p) => p.type === 'day')?.value || '0', 10);
    return y * 10000 + m * 100 + d;
  } catch {
    return 0;
  }
}

/**
 * True when the newest opening batch falls in the current Saturday–Friday week. After Friday's
 * openings the batch is still the newest, but calling it "this week" from Saturday on is wrong.
 */
export function isLatestOpeningBatchThisWeek(maxOpeningScore?: number): boolean {
  if (!maxOpeningScore || maxOpeningScore <= 0) return true;
  const weekStart = getCurrentWeekStartPersianScore();
  return !weekStart || maxOpeningScore >= weekStart;
}

/**
 * The newest opening batch the site calls «افتتاحیه‌های این هفته»: announced openings count only from
 * two days before (Wednesday for Friday), so next week's announcement never takes the tab over.
 */
export function latestOpeningScore(openingDates: (string | undefined)[], now: Date = new Date()): number {
  const limit = getTodayPersianScore(new Date(now.getTime() + 2 * 86_400_000));
  const scores = openingDates.map((d) => parsePersianDateToScore(d)).filter((s) => s > 0);
  if (!scores.length) return 0;
  const today = getTodayPersianScore(now);
  const due = scores.filter((s) => s <= limit);
  if (!due.length) return limit;
  const top = Math.max(...due);
  // One lone early announcement does not push last Friday's openings off the list.
  if (top <= today || due.filter((s) => s >= top - 2).length >= 2) return top;
  const past = due.filter((s) => s <= today);
  return past.length ? Math.max(...past) : top;
}

/**
 * The day the openings tours are for: the chosen day, or the coming opening night when the batch
 * they are built from has not opened by then.
 */
export function openingNight(openingDates: (string | undefined)[], on: Date = new Date()): Date {
  const batch = latestOpeningScore(openingDates, on);
  for (let d = 0; d < 7; d++) {
    const day = new Date(on.getTime() + d * 86_400_000);
    if (getTodayPersianScore(day) >= batch) return day;
  }
  return on;
}

/** true for an announced show: its opening day is still ahead. */
export function isNotYetOpen(show?: { openingDate?: string } | null, now: Date = new Date()): boolean {
  return Boolean(show?.openingDate) && parsePersianDateToScore(show!.openingDate) > getTodayPersianScore(now);
}

/**
 * Parses exhibition closing date or fullDateRange into a numerical score (YYYYMMDD).
 * Example: '26 آبان 1405' -> 14050826
 */
export function parsePersianEndDateToScore(fullRange?: string, closingDate?: string): number {
  const text = (closingDate || fullRange || '').trim();
  if (!text || text.includes('ادامه نمایشگاه')) return 99999999;

  const part = text.includes('تا') ? text.split('تا')[1].trim() : text;
  const enStr = part
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .trim();

  const yearMatch = enStr.match(/\b(14\d{2})\b/);
  const year = yearMatch ? parseInt(yearMatch[1], 10) : 1405;

  let month = 0;
  for (const [mName, mNum] of Object.entries(PERSIAN_MONTHS)) {
    if (part.includes(mName)) {
      month = mNum;
      break;
    }
  }

  const numbers = enStr.match(/\b(\d{1,2})\b/g);
  let day = 1;
  if (numbers) {
    for (const n of numbers) {
      const val = parseInt(n, 10);
      if (val >= 1 && val <= 31) {
        day = val;
        break;
      }
    }
  }

  if (!month) return 99999999;
  return year * 10000 + month * 100 + day;
}

/**
 * Checks if an exhibition's closing date has already passed.
 */
export function isExhibitionExpired(
  exhibition?: { fullDateRange?: string; closingDate?: string } | null,
  referenceScore?: number
): boolean {
  if (!exhibition) return false;
  const today = referenceScore || getTodayPersianScore();
  const endScore = parsePersianEndDateToScore(exhibition.fullDateRange, exhibition.closingDate);
  return endScore < today;
}

/** «رو به پایان»: a show's last five days, today included. */
export function closingLimitScore(now: Date = new Date()): number {
  return getTodayPersianScore(new Date(now.getTime() + 4 * 86_400_000));
}

export interface ExhibitionStatusInfo {
  isThisWeek: boolean;
  isExpired: boolean;
  isClosingToday: boolean;
  isClosingSoon: boolean;
  statusBadge: string;
  badgeType: 'opening' | 'closing-today' | 'closing-soon' | 'ongoing' | 'ended';
  closingLabel?: string;
}

/**
 * Intelligently resolves exhibition display status.
 * Prevents showing stale "افتتاحیه: ۲ ماه پیش" for exhibitions that opened weeks ago.
 */
export function getExhibitionStatus(
  exhibition?: { openingDate?: string; fullDateRange?: string; closingDate?: string } | null,
  maxOpeningScore?: number
): ExhibitionStatusInfo {
  if (!exhibition) {
    return {
      isThisWeek: false,
      isExpired: false,
      isClosingToday: false,
      isClosingSoon: false,
      statusBadge: 'افتتاحیه: جمعه‌ها ۱۶:۰۰ الی ۲۰:۰۰',
      badgeType: 'opening'
    };
  }

  const todayScore = getTodayPersianScore();
  const openScore = parsePersianDateToScore(exhibition.openingDate);
  const endScore = parsePersianEndDateToScore(exhibition.fullDateRange, exhibition.closingDate);

  const isExpired = endScore < todayScore;
  const isClosingToday = endScore === todayScore;
  const isClosingSoon = !isClosingToday && endScore > todayScore && endScore <= closingLimitScore();

  const isThisWeek = maxOpeningScore && maxOpeningScore > 0
    ? openScore >= maxOpeningScore - 2 && openScore <= maxOpeningScore
    : openScore >= todayScore - 3 && openScore <= todayScore + 1;

  // Format clean Persian closing date (e.g. "۲۶ آبان")
  let cleanEnd = '';
  if (exhibition.closingDate) {
    cleanEnd = exhibition.closingDate.replace(/\b14\d{2}\b/, '').trim();
  } else if (exhibition.fullDateRange && exhibition.fullDateRange.includes('تا')) {
    cleanEnd = exhibition.fullDateRange.split('تا')[1].replace(/\b14\d{2}\b/, '').trim();
  }

  const closingFormatted = cleanEnd ? toPersianDigits(cleanEnd) : '';

  // A gallery with no current show falls back to its last one; never call a finished show «در حال برگزاری».
  if (isExpired) {
    return {
      isThisWeek: false,
      isExpired: true,
      isClosingToday: false,
      isClosingSoon: false,
      statusBadge: closingFormatted ? `پایان‌یافته (${closingFormatted})` : 'پایان‌یافته',
      badgeType: 'ended',
      closingLabel: closingFormatted ? `پایان ${closingFormatted}` : undefined
    };
  }

  // An announced show is never «در حال برگزاری», whichever week it opens.
  if (openScore >= todayScore || (isThisWeek && !isClosingToday && !isClosingSoon)) {
    const rawOpen = exhibition.openingDate ? toPersianDigits(exhibition.openingDate) : 'جمعه این هفته';
    return {
      isThisWeek,
      isExpired: false,
      isClosingToday: false,
      isClosingSoon: false,
      statusBadge: `افتتاحیه: ${rawOpen}`,
      badgeType: 'opening',
      closingLabel: closingFormatted ? `تا ${closingFormatted}` : undefined
    };
  }

  if (isClosingToday) {
    return {
      isThisWeek: false,
      isExpired: false,
      isClosingToday: true,
      isClosingSoon: false,
      statusBadge: 'امروز: آخرین روز نمایشگاه',
      badgeType: 'closing-today',
      closingLabel: 'پایان امروز'
    };
  }

  if (isClosingSoon) {
    return {
      isThisWeek: false,
      isExpired: false,
      isClosingToday: false,
      isClosingSoon: true,
      statusBadge: closingFormatted ? `روزهای پایانی (تا ${closingFormatted})` : 'روزهای پایانی نمایشگاه',
      badgeType: 'closing-soon',
      closingLabel: closingFormatted ? `تا ${closingFormatted}` : undefined
    };
  }

  // Ongoing exhibition from previous cycles
  const badgeLabel = closingFormatted
    ? `در حال برگزاری (تا ${closingFormatted})`
    : (exhibition.openingDate ? `در حال برگزاری (${toPersianDigits(exhibition.openingDate)})` : 'نمایشگاه جاری');

  return {
    isThisWeek: false,
    isExpired: isExpired,
    isClosingToday: false,
    isClosingSoon: false,
    statusBadge: badgeLabel,
    badgeType: 'ongoing',
    closingLabel: closingFormatted ? `تا ${closingFormatted}` : undefined
  };
}

/**
 * Determines whether an exhibition opened during the current week cycle (latest Friday/Thursday).
 */
export function isThisWeekOpening(openingDate?: string, maxScore?: number): boolean {
  if (!openingDate) return false;
  const score = parsePersianDateToScore(openingDate);
  if (!score || score <= 0) return false;
  if (!maxScore || maxScore <= 0) return true;
  return score >= maxScore - 2 && score <= maxScore;
}

/**
 * Verified curated medium dictionary for exhibitions by eventId
 */
export const EVENT_MEDIUM_MAP: Record<number | string, string> = {
  21472: 'طراحی و نقاشی',
  21473: 'نقاشی',
  21582: 'نقاشی',
  21477: 'نقاشی',
  21551: 'گنجینه و اسناد هنر معاصر',
  21521: 'نقاشی معاصر',
  21526: 'نقاشی',
  21535: 'عکاسی',
  21534: 'نقاشی',
  21544: 'نقاشی',
  21543: 'طراحی و گرافیک',
  21537: 'طراحی',
  21523: 'نقاشی',
  21532: 'نقاشی و میکسد مدیا',
  21547: 'نقاشی فیگوراتیو',
  21548: 'نقاشی',
  21545: 'مجموعه نقاشی معاصر',
  21536: 'مجسمه‌سازی و حجم',
  21519: 'طراحی و نقاشی',
  21541: 'نقاشی',
  21569: 'هنر الیاف و میکسد مدیا',
  21531: 'نقاشی',
  21550: 'چیدمان و کانسپچوال',
  21553: 'نقاشی',
  21511: 'نقاشی',
  21505: 'عکاسی',
  21503: 'نقاشی',
  21440: 'مجسمه‌سازی و چیدمان',
  21442: 'مجسمه و پاپیه‌ماشه',
  21369: 'نقاشی معاصر',
  21527: 'چاپ دستی و طراحی',
  21549: 'طراحی',
  21474: 'عکاسی',
  21546: 'نقاشی و کلاژ',
  21542: 'مجسمه‌سازی و حجم',
  21504: 'عکاسی',
  21354: 'نقاشی روی کاغذ',
  21514: 'نقاشی',
  21518: 'خوشنویسی و نقاشی‌خط',
  21516: 'زیورآلات و مجسمه پوشیدنی',
  21481: 'پرتره و نقاشی فیگوراتیو',
  21522: 'خوشنویسی و نقاشی‌خط',
  21425: 'نقاشی منظره',
  21507: 'عکاسی',
  21495: 'نقاشی‌خط',
  21528: 'نقاشی و کلاژ',
  21540: 'چیدمان (اینستالیشن)',
  21556: 'عکاسی',
  21579: 'چیدمان و هنر پارچه',
  21578: 'عکاسی',
  21577: 'نقاشی',
  21580: 'نقاشی و طراحی',
  21583: 'هنر معاصر و چندرسانه‌ای',
  21555: 'نقاشی',
  21584: 'نقاشی',
  21576: 'نقاشی',
  21552: 'هنر الیاف و بافت',
  21581: 'عکاسی',
  21568: 'نقاشی',
  21554: 'نقاشی',
  21558: 'نقاشی',
  // نگارخانه‌های شهرستان
  21530: 'نقاشی',
  21567: 'چندرسانه‌ای و نقاشی',
  21499: 'مجسمه‌سازی و حجم',
  21493: 'کاریکاتور و مجسمه',
  21466: 'نقاشی',
  21417: 'عکاسی',
  21570: 'نقاشی',
  21557: 'نقاشی و چاپ دستی'
};

/**
 * Detects the exhibition art medium or subject (نقاشی، عکاسی، مجسمه‌سازی، خوشنویسی، و غیره)
 * Accurately disambiguates media instead of defaulting to generic 'هنرهای تجسمی'
 */
const MEDIUM_RULES = (mediumRules as { rules: { medium: string; patterns: string[] }[] }).rules.map((r) => ({
  medium: r.medium,
  res: r.patterns.map((p) => new RegExp(p, 'i'))
}));
const MEDIUM_COMBOS = (mediumRules as { combos: { media: string[]; label: string }[] }).combos;
export const MEDIUM_UNKNOWN: string = (mediumRules as { unknown: string }).unknown;

function normalizeMediumText(s?: string): string {
  return ` ${(s || '')
    .replace(/[ي]/g, 'ی')
    .replace(/[ك]/g, 'ک')
    .replace(/[\u200c\u200f\u200e]/g, ' ')
    .replace(/[\u064b-\u065f\u0670]/g, '')
    .replace(/\s+/g, ' ')
    .toLowerCase()} `;
}

function mediaInText(text?: string): string[] {
  let t = normalizeMediumText(text);
  const found: string[] = [];
  for (const rule of MEDIUM_RULES) {
    if (rule.res.some((re) => re.test(t))) {
      found.push(rule.medium);
      if (rule.medium === 'نقاشی‌خط') t = t.replace(/نقاشی ?خط/g, ' ');
    }
  }
  return found;
}

/** Same decision as scripts/medium-classifier.cjs (kept in sync by scripts/smoke-test.mjs). */
export function classifyMediumFromText(title?: string, artist?: string, type?: string, titleEn?: string): string | null {
  const score = new Map<string, number>();
  const add = (text: string | undefined, w: number) => {
    for (const m of mediaInText(text)) score.set(m, (score.get(m) || 0) + w);
  };
  add(title, 3);
  add(titleEn, 3);
  add(type, 2);
  // artist line only when it describes the show («نمایشگاه گروهی نقاشی»); names hit by accident (فرشید → فرش)
  if (/نمایشگاه|گروهی|آثار|exhibition/i.test(artist || '')) add(artist, 2);
  const ranked = [...score.entries()].filter(([, v]) => v >= 2).sort((a, b) => b[1] - a[1]);
  if (!ranked.length) return null;
  if (ranked.length === 1) return ranked[0][0];
  const [first, second] = ranked;
  const combo = MEDIUM_COMBOS.find((c) => c.media.includes(first[0]) && c.media.includes(second[0]));
  if (second[1] >= first[1] * 0.6) return combo ? combo.label : null;
  return first[0];
}

/**
 * Exhibition medium, best evidence first:
 * 1. what the data says (admin choice, or the server classifier: title/type, the show's own page, poster vision)
 * 2. verified per-event entries in EVENT_MEDIUM_MAP
 * 3. keywords in title / type / artist line
 * 4. «نامشخص» — never a guessed default
 */
export function getExhibitionMedium(
  title?: string,
  artist?: string,
  type?: string,
  eventId?: number | string,
  customMedium?: string
): string {
  const custom = (customMedium || '').trim();
  if (custom && custom !== 'هنرهای تجسمی' && custom !== MEDIUM_UNKNOWN) return custom;

  if (eventId && EVENT_MEDIUM_MAP[eventId]) {
    return EVENT_MEDIUM_MAP[eventId];
  }

  return classifyMediumFromText(title, artist, type) || MEDIUM_UNKNOWN;
}

/**
 * Cleans up raw gallery addresses, stripping out HTML entities like &nbsp;,
 * excess spaces, and duplicate city names.
 */
// Galleryinfo often appends phone numbers, closing days, hours, website and email to the address
// text (user report, 17 Azar: «http://www. Ngalleryteh@gmail.com» on the N Gallery card).
// Cut the address at the first of those. Digits are mapped one-to-one, so indexes stay valid.
export function stripAddressExtras(addr: string): string {
  const latin = addr
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  const patterns = [
    /(?:\+98|(?<!\d)0)\d{2,3}[-\s]?\d{6,8}/,
    // phones written in groups: «021 2621 5788», «021-8882 5322», «2201 9863»
    /(?:\+98[-\s]?|(?<!\d)0)\d{2,3}[-\s]+\d{3,4}[-\s]?\d{4}(?!\d)/,
    /(?<![\d/])\d{4}[-\s]\d{4}(?![\d/])/,
    /\d{8,}/,
    /روزهای تعطیل/,
    /ساعات کار/,
    /https?:\/\//i,
    /www\./i,
    /[\w.+-]+@[\w-]+(?:\.\w+)?/,
    /مسیریابی/,
  ];
  let cut = latin.length;
  for (const re of patterns) {
    const m = latin.match(re);
    if (m && m.index !== undefined && m.index > 10) cut = Math.min(cut, m.index);
  }
  return addr
    .slice(0, cut)
    .replace(/[\s،,.\-]+$/, '')
    // a label in front of the address: «آدرس:», «آدرس جدید گالری:», «نشانی:»
    .replace(/^(?:(تهران)[،,\s]+)?(?:آدرس|نشانی)(?:\s+جدید)?(?:\s+(?:گالری|نگارخانه))?\s*[:：]?\s*/, (_m, city) => (city ? `${city}، ` : ''))
    .trim();
}

export function formatGalleryAddress(raw: string = ''): string {
  if (!raw) return '';
  return stripAddressExtras(raw
    .replace(/&nbsp;/gi, ' ')
    .replace(/&zwnj;/gi, '\u200c')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#[0-9]+;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim())
    .replace(/^(تهران|کرج|مشهد|شیراز|اصفهان|تبریز|کاشان|بجنورد)[،\s]+(تهران|کرج|مشهد|شیراز|اصفهان|تبریز|کاشان|بجنورد)[،\s]+/g, '$1، ')
    .replace(/^(تهران|کرج|مشهد|شیراز|اصفهان|تبریز|کاشان|بجنورد)\s+([^،\s])/g, '$1، $2')
    // «پلاک۵۰ طبقه۴» → «پلاک ۵۰ طبقه ۴», «ماندلا(جردن)» → «ماندلا (جردن)»
    .replace(/([\u0600-\u065F\u066E-\u06EF\u06FA-\u06FF])(?=[0-9۰-۹٠-٩])/g, '$1 ')
    .replace(/([^\s(])\(/g, '$1 (')
    .replace(/\(\s+/g, '(');
}

export interface StartLocationHub {
  id: string;
  label: string;
  lat: number;
  lng: number;
}

export const TEHRAN_START_HUBS: StartLocationHub[] = [
  { id: 'saadat_abad', label: 'سعادت‌آباد (میدان کاج)', lat: 35.7825, lng: 51.3730 },
  { id: 'shahrak_gharb', label: 'شهرک غرب (میدان صنعت)', lat: 35.7535, lng: 51.3705 },
  { id: 'vanak', label: 'میدان ونک', lat: 35.7575, lng: 51.4100 },
  { id: 'valiasr', label: 'میدان ولیعصر', lat: 35.7118, lng: 51.4072 },
  { id: 'enghelab', label: 'میدان انقلاب', lat: 35.7008, lng: 51.3912 },
  { id: 'karimkhan', label: 'پل کریم‌خان زند', lat: 35.7180, lng: 51.4190 },
  { id: 'tajrish', label: 'میدان تجریش', lat: 35.8052, lng: 51.4312 },
  { id: 'niavaran', label: 'میدان باهنر (نیاوران)', lat: 35.8160, lng: 51.4700 },
  { id: 'pasdaran', label: 'چهارراه پاسداران', lat: 35.7720, lng: 51.4650 },
  { id: 'tehranpars', label: 'فلکه اول تهرانپارس', lat: 35.7280, lng: 51.5280 },
  { id: 'sadeghiyeh', label: 'صادقیه (فلکه دوم)', lat: 35.7210, lng: 51.3380 },
  { id: 'yousef_abad', label: 'یوسف‌آباد (میدان کلانتری)', lat: 35.7330, lng: 51.4080 },
  { id: 'gisha', label: 'گیشا (کوی نصر)', lat: 35.7340, lng: 51.3760 },
  { id: 'fereshteh', label: 'خیابان فرشته (الهیه)', lat: 35.7940, lng: 51.4240 },
  { id: 'seyed_khandan', label: 'پل سیدخندان', lat: 35.7425, lng: 51.4440 },
  { id: 'resalat', label: 'میدان رسالت', lat: 35.7330, lng: 51.4920 },
  { id: 'ekbatan', label: 'شهرک اکباتان', lat: 35.7090, lng: 51.3090 }
];




/**
 * Search key: Arabic ي/ك/ة/أ become Persian letters, diacritics and tatweel go, the zero-width
 * non-joiner becomes a space, digits become Latin, letters lower-case. Typing «كاظم خراساني» on an
 * Arabic keyboard then finds «کاظم خراسانی».
 */
export function normalizeForSearch(s?: string | null): string {
  return (s || '')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ة/g, 'ه')
    .replace(/[أإٱ]/g, 'ا')
    .replace(/ؤ/g, 'و')
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[‌‍‎‏]/g, ' ')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .trim();
}

const WORD_BREAK = /[\s،,.\-()/:؛«»"']/;

/**
 * Normalized text with its spaces removed, and for each remaining character whether it starts a word.
 * Persian writes the same word joined, spaced or with a ZWNJ («کریمخان», «کریم خان», «کریم‌خان»), so
 * search compares both sides without spaces (escape 21 Azar 1405: «کریمخان» found 12 galleries, «کریم‌خان» 24).
 */
function compactWithWordStarts(text: string | null | undefined): { s: string; starts: boolean[] } {
  const t = normalizeForSearch(text);
  let s = '';
  const starts: boolean[] = [];
  for (let i = 0; i < t.length; i++) {
    if (/\s/.test(t[i])) continue;
    s += t[i];
    starts.push(i === 0 || WORD_BREAK.test(t[i - 1]));
  }
  return { s, starts };
}

const compactQuery = (query: string) => query.replace(/\s+/g, '');

/** True if `query` (already normalized) occurs anywhere in `text`, ignoring spaces on both sides. */
export function searchIncludes(text: string | null | undefined, query: string): boolean {
  const q = compactQuery(query);
  if (!q) return false;
  return normalizeForSearch(text).replace(/\s+/g, '').includes(q);
}

/**
 * True if `query` (already normalized) starts a word in `text`, ignoring spaces on both sides:
 * «کریم» and «کریم خان» match «خیابان کریمخان»; «ارسیا» does not match «پارسیان».
 */
export function matchesAtWordStart(text: string | null | undefined, query: string): boolean {
  const q = compactQuery(query);
  if (!q) return false;
  const { s, starts } = compactWithWordStarts(text);
  let i = s.indexOf(q);
  while (i !== -1) {
    if (starts[i]) return true;
    i = s.indexOf(q, i + 1);
  }
  return false;
}
