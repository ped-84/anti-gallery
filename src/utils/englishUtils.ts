import {
  TrafficCondition,
  TrafficConfig,
  ExhibitionStatusInfo,
  StartLocationHub,
  TEHRAN_START_HUBS,
  getExhibitionMedium,
  parsePersianDateToScore,
  parsePersianEndDateToScore,
  getTodayPersianScore
} from './persianUtils';
import {
  GALLERY_NAME_EN_BY_ID,
  GALLERY_ADDRESS_EN_BY_ID,
  EXHIBITION_TITLE_EN_BY_ID,
  EXHIBITION_TITLE_EN_BY_FA,
  ARTIST_NAME_EN_MAP,
  MEDIUM_FA_TO_EN,
  ROAD_ROUTE_LABEL_EN_MAP
} from '../data/translationsEn';

export const TRAFFIC_MODELS_EN: Record<TrafficCondition, TrafficConfig> = {
  normal: {
    condition: 'normal',
    label: 'Normal Hours (Smooth)',
    shortLabel: 'Normal',
    multiplier: 1.0,
    description: 'Smooth off-peak traffic across Tehran arteries'
  },
  peak: {
    condition: 'peak',
    label: 'Evening Rush (16:00–20:30)',
    shortLabel: 'Peak',
    multiplier: 1.55,
    description: 'Peak gallery-opening evening congestion across busy Tehran avenues'
  },
  weekend: {
    condition: 'weekend',
    label: 'Friday & Public Holidays',
    shortLabel: 'Friday',
    multiplier: 1.2,
    description: 'Lighter urban traffic with busy northern hubs on Fridays'
  }
};

const HUB_EN_LABELS: Record<string, string> = {
  saadat_abad: 'Saadat Abad (Kaj Sq.)',
  shahrak_gharb: 'Shahrak-e Gharb (Sanat Sq.)',
  vanak: 'Vanak Sq.',
  valiasr: 'Valiasr Sq.',
  enghelab: 'Enghelab Sq.',
  karimkhan: 'Karimkhan Bridge',
  tajrish: 'Tajrish Sq.',
  niavaran: 'Niavaran (Bahonar Sq.)',
  pasdaran: 'Pasdaran Crossroads',
  tehranpars: 'Tehranpars (1st Sq.)',
  sadeghiyeh: 'Sadeghiyeh (2nd Sq.)',
  yousef_abad: 'Yousef Abad (Kalantari Sq.)',
  gisha: 'Gisha (Kuy-e Nasr)',
  fereshteh: 'Fereshteh St. (Elahiyeh)',
  seyed_khandan: 'Seyed Khandan Bridge',
  resalat: 'Resalat Sq.',
  ekbatan: 'Ekbatan Town'
};

export const TEHRAN_START_HUBS_EN: StartLocationHub[] = TEHRAN_START_HUBS.map((h) => ({
  ...h,
  label: HUB_EN_LABELS[h.id] || h.label
}));

/** Normalize Persian digits to Western ASCII digits (0-9) */
export function toLatinDigits(input: number | string | null | undefined): string {
  if (input === null || input === undefined) return '';
  return String(input)
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

/** Exact Jalali (Solar Hijri) to Gregorian [year, month, day] conversion */
export function jalaliToGregorian(jy: number, jm: number, jd: number): [number, number, number] {
  let gy = jy <= 979 ? 621 : 1600;
  let y = jy <= 979 ? jy : jy - 979;
  let days =
    365 * y +
    Math.floor(y / 33) * 8 +
    Math.floor(((y % 33) + 3) / 4) +
    78 +
    jd +
    (jm < 7 ? (jm - 1) * 31 : (jm - 7) * 30 + 186);
  gy += 400 * Math.floor(days / 146097);
  days %= 146097;
  if (days > 36524) {
    gy += 100 * Math.floor(--days / 36524);
    days %= 36524;
    if (days >= 365) days++;
  }
  gy += 4 * Math.floor(days / 1461);
  days %= 1461;
  gy += Math.floor((days - 1) / 365);
  if (days > 365) days = (days - 1) % 365;
  let gd = days + 1;
  const isLeap = (gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0;
  const monthDays = [0, 31, isLeap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let gm = 0;
  for (gm = 1; gm <= 12 && gd > monthDays[gm]; gm++) gd -= monthDays[gm];
  return [gy, gm, gd];
}

const PERSIAN_MONTHS: Record<string, number> = {
  فروردین: 1,
  اردیبهشت: 2,
  خرداد: 3,
  تیر: 4,
  مرداد: 5,
  شهریور: 6,
  مهر: 7,
  آبان: 8,
  آذر: 9,
  دی: 10,
  بهمن: 11,
  اسفند: 12
};

const EN_MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const EN_WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export interface ParsedGregorianDate {
  year: number;
  month: number;
  day: number;
  weekdayShort: string;
  monthShort: string;
  formattedShort: string;
  formattedWithWeekday: string;
}

export function parsePersianDateToGregorian(dateStr?: string | null): ParsedGregorianDate | null {
  if (!dateStr) return null;
  const enStr = toLatinDigits(dateStr).trim();
  let jm = 0;
  for (const [mName, mNum] of Object.entries(PERSIAN_MONTHS)) {
    if (enStr.includes(mName)) {
      jm = mNum;
      break;
    }
  }
  if (!jm) return null;

  const yearMatch = enStr.match(/\b(14\d{2})\b/);
  const jy = yearMatch ? parseInt(yearMatch[1], 10) : 1405;

  const numbers = enStr.match(/\b(\d{1,2})\b/g);
  let jd = 1;
  if (numbers) {
    for (const n of numbers) {
      const val = parseInt(n, 10);
      if (val >= 1 && val <= 31) {
        jd = val;
        break;
      }
    }
  }

  const [gy, gm, gd] = jalaliToGregorian(jy, jm, jd);
  const dt = new Date(Date.UTC(gy, gm - 1, gd, 12, 0, 0));
  const weekdayShort = EN_WEEKDAYS_SHORT[dt.getUTCDay()];
  const monthShort = EN_MONTHS_SHORT[gm - 1];
  return {
    year: gy,
    month: gm,
    day: gd,
    weekdayShort,
    monthShort,
    formattedShort: `${monthShort} ${gd}`,
    formattedWithWeekday: `${weekdayShort}, ${monthShort} ${gd}`
  };
}

export function formatGregorianDateRange(fullRange?: string, openingDate?: string, closingDate?: string): string {
  let startStr = openingDate || '';
  let endStr = closingDate || '';
  if (fullRange && fullRange.includes('تا')) {
    const parts = fullRange.split('تا');
    if (!startStr) startStr = parts[0].trim();
    if (!endStr) endStr = parts[1].trim();
  }
  const startG = parsePersianDateToGregorian(startStr);
  const endG = parsePersianDateToGregorian(endStr);
  if (startG && endG) {
    if (startG.year === endG.year) {
      return `${startG.formattedShort} – ${endG.formattedShort}, ${endG.year}`;
    }
    return `${startG.formattedShort}, ${startG.year} – ${endG.formattedShort}, ${endG.year}`;
  }
  if (startG) return `From ${startG.formattedShort}, ${startG.year}`;
  if (endG) return `Until ${endG.formattedShort}, ${endG.year}`;
  return '';
}

/** Readable English distance: "450 m", "1.3 km" */
export function formatDistanceEn(km: number | null | undefined): string {
  if (km === null || km === undefined || !Number.isFinite(km)) return '';
  if (km < 1) return `${Math.max(10, Math.round((km * 1000) / 10) * 10)} m`;
  const v = km >= 10 ? Math.round(km).toString() : km.toFixed(1).replace(/\.0$/, '');
  return `${v} km`;
}

/** Clean 24-hour English visiting hours: "16:00 – 20:00" */
export function formatHoursEn(raw: string | null | undefined): string {
  if (!raw || !raw.trim()) return '';
  const latin = toLatinDigits(raw);
  const re = /(\d{1,2})(?::(\d{2}))?\s*(?:الی|تا|-|–|—|to)\s*(\d{1,2})(?::(\d{2}))?/gi;
  const parts: string[] = [];
  const t = (h: string, m?: string) => {
    const hh = String(Number(h)).padStart(2, '0');
    const mm = m ? m.padStart(2, '0') : '00';
    return `${hh}:${mm}`;
  };
  let m: RegExpExecArray | null;
  while ((m = re.exec(latin)) !== null) parts.push(`${t(m[1], m[2])} – ${t(m[3], m[4])}`);
  return parts.length ? parts.join(' & ') : latin.trim();
}

/** Readable compact English duration: "45 min", "1h 5m", "2h" */
export function formatDurationEn(totalMinutes: number): string {
  const t = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(t / 60);
  const m = t % 60;
  if (!h) return `${m} min`;
  return `${h}h${m ? ` ${m}m` : ''}`;
}

export function getExhibitionStatusEn(
  exhibition?: { openingDate?: string; fullDateRange?: string; closingDate?: string } | null,
  maxOpeningScore?: number
): ExhibitionStatusInfo {
  if (!exhibition) {
    return {
      isThisWeek: false,
      isExpired: false,
      isClosingToday: false,
      isClosingSoon: false,
      statusBadge: 'Openings: Fri 16:00–20:00',
      badgeType: 'opening'
    };
  }

  const todayScore = getTodayPersianScore();
  const openScore = parsePersianDateToScore(exhibition.openingDate);
  const endScore = parsePersianEndDateToScore(exhibition.fullDateRange, exhibition.closingDate);

  const isExpired = endScore < todayScore;
  const isClosingToday = endScore === todayScore;
  const isClosingSoon = !isClosingToday && endScore > todayScore && endScore <= todayScore + 3;

  const isThisWeek =
    maxOpeningScore && maxOpeningScore > 0
      ? openScore >= maxOpeningScore - 2 && openScore <= maxOpeningScore
      : openScore >= todayScore - 3 && openScore <= todayScore + 1;

  const openG = parsePersianDateToGregorian(exhibition.openingDate);
  let endSource = exhibition.closingDate || '';
  if (!endSource && exhibition.fullDateRange?.includes('تا')) {
    endSource = exhibition.fullDateRange.split('تا')[1].trim();
  }
  const endG = parsePersianDateToGregorian(endSource);

  if (isThisWeek) {
    return {
      isThisWeek: true,
      isExpired: false,
      isClosingToday: false,
      isClosingSoon: false,
      statusBadge: openG ? `Opening: ${openG.formattedWithWeekday}` : 'Opening This Friday',
      badgeType: 'opening',
      closingLabel: endG ? `Until ${endG.formattedShort}` : undefined
    };
  }

  if (isClosingToday) {
    return {
      isThisWeek: false,
      isExpired: false,
      isClosingToday: true,
      isClosingSoon: false,
      statusBadge: 'Today: Final Day',
      badgeType: 'closing-today',
      closingLabel: 'Ends Today'
    };
  }

  if (isClosingSoon) {
    return {
      isThisWeek: false,
      isExpired: false,
      isClosingToday: false,
      isClosingSoon: true,
      statusBadge: endG ? `Ending Soon (${endG.formattedShort})` : 'Final Days',
      badgeType: 'closing-soon',
      closingLabel: endG ? `Until ${endG.formattedShort}` : undefined
    };
  }

  const badgeLabel = endG
    ? `Ongoing (Until ${endG.formattedShort})`
    : openG
    ? `Ongoing (From ${openG.formattedShort})`
    : 'Current Exhibition';

  return {
    isThisWeek: false,
    isExpired,
    isClosingToday: false,
    isClosingSoon: false,
    statusBadge: badgeLabel,
    badgeType: 'ongoing',
    closingLabel: endG ? `Until ${endG.formattedShort}` : undefined
  };
}

/**
 * Clean Persian-to-Latin phonetic transliterator for fallback names, titles & streets.
 * Ensures zero Persian/Arabic characters ever leak into the /en UI.
 */
export function transliteratePersianToLatin(input: string): string {
  if (!input) return '';
  let text = toLatinDigits(input)
    .replace(/[\u200c\u200f\u200e\u202a-\u202e\u064b-\u065f\u0670]/g, (ch) => (ch === '\u200c' ? '-' : ''))
    .replace(/[ي]/g, 'ی')
    .replace(/[ك]/g, 'ک')
    .replace(/[ة]/g, 'ه');

  // If no Persian/Arabic characters, return cleaned text
  if (!/[\u0600-\u06FF]/.test(text)) return text.replace(/\s+/g, ' ').trim();

  const charMap: Record<string, string> = {
    ا: 'a',
    آ: 'a',
    أ: 'a',
    إ: 'e',
    ب: 'b',
    پ: 'p',
    ت: 't',
    ث: 's',
    ج: 'j',
    چ: 'ch',
    ح: 'h',
    خ: 'kh',
    د: 'd',
    ذ: 'z',
    ر: 'r',
    ز: 'z',
    ژ: 'zh',
    س: 's',
    ش: 'sh',
    ص: 's',
    ض: 'z',
    ط: 't',
    ظ: 'z',
    ع: 'a',
    غ: 'gh',
    ف: 'f',
    ق: 'gh',
    ک: 'k',
    گ: 'g',
    ل: 'l',
    م: 'm',
    ن: 'n',
    و: 'o',
    ه: 'h',
    ی: 'i',
    ئ: 'y',
    ء: '',
    '،': ',',
    '؛': ';',
    '؟': '?',
    '«': '"',
    '»': '"'
  };

  const words = text.split(/\s+/);
  const out = words.map((word) => {
    if (!/[\u0600-\u06FF]/.test(word)) return word;
    let res = '';
    for (let i = 0; i < word.length; i++) {
      const ch = word[i];
      if (i === 0 && (ch === 'ا' || ch === 'آ')) {
        res += 'A';
        continue;
      }
      if (i === 0 && ch === 'و') {
        res += word.length === 1 ? '&' : 'V';
        continue;
      }
      if (ch === 'و' && i > 0 && i < word.length - 1) {
        res += 'oo';
        continue;
      }
      res += charMap[ch] !== undefined ? charMap[ch] : ch;
    }
    if (res.length > 0 && /^[a-z]/.test(res)) {
      res = res[0].toUpperCase() + res.slice(1);
    }
    return res;
  });

  return out.join(' ').replace(/\s+/g, ' ').trim();
}

export function getGalleryDisplayNameEn(gallery?: {
  id?: number;
  nameEn?: string;
  nameFa?: string;
  name?: string;
} | null): string {
  if (!gallery) return '';
  if (gallery.nameEn && !/[\u0600-\u06FF]/.test(gallery.nameEn)) {
    return gallery.nameEn.trim();
  }
  if (gallery.id !== undefined && GALLERY_NAME_EN_BY_ID[gallery.id]) {
    return GALLERY_NAME_EN_BY_ID[gallery.id];
  }
  const en = (gallery.name || '').trim();
  if (en && !/[\u0600-\u06FF]/.test(en)) {
    if (en === 'Sales Gallery') return 'Saless Gallery';
    if (en === 'e1 Gallery') return 'E1 Gallery';
    if (en === 'IranShahr Gallery') return 'Iranshahr Gallery';
    return en;
  }
  const fa = (gallery.nameFa || gallery.name || '').trim();
  if (fa) {
    const clean = fa.replace(/^گالری\s+|^نگارخانه\s+/, '').trim();
    const translit = transliteratePersianToLatin(clean);
    if (fa.startsWith('گالری') || fa.startsWith('نگارخانه')) {
      return `${translit} Gallery`;
    }
    return translit;
  }
  return 'Art Gallery';
}

export function formatGalleryAddressEn(gallery?: {
  id?: number;
  addressEn?: string;
  addressFa?: string;
  address?: string;
} | null): string {
  if (!gallery) return '';
  if (gallery.addressEn && !/[\u0600-\u06FF]/.test(gallery.addressEn)) {
    return gallery.addressEn.trim();
  }
  if (gallery.id !== undefined && GALLERY_ADDRESS_EN_BY_ID[gallery.id]) {
    return GALLERY_ADDRESS_EN_BY_ID[gallery.id];
  }

  let raw = toLatinDigits(gallery.addressFa || gallery.address || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&zwnj;/gi, ' ')
    .replace(/روزهای تعطیل[\s\S]*/i, '')
    .replace(/ساعات کار[\s\S]*/i, '')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\S+@\S+/g, '')
    .replace(/\b0?21[-\s]?\d{4}[-\s]?\d{4}\b/g, '')
    .replace(/مسیریابی/g, '')
    .trim();

  if (!/[\u0600-\u06FF]/.test(raw)) return raw;

  const replacements: Array<[RegExp, string]> = [
    [/تهران/g, 'Tehran'],
    [/خیابان/g, 'St.'],
    [/خ\s+/g, 'St. '],
    [/کوچه‌ی|کوچه/g, 'Alley'],
    [/بن‌بست|بن بست/g, 'Dead End'],
    [/پلاک|شماره|پ\s+/g, 'No. '],
    [/طبقه/g, 'Floor'],
    [/واحد/g, 'Unit'],
    [/میدان/g, 'Sq.'],
    [/بلوار/g, 'Blvd.'],
    [/بزرگراه/g, 'Expy.'],
    [/چهارراه/g, 'Crossroads'],
    [/نبش/g, 'Corner of'],
    [/روبه\s*روی|روبروی/g, 'Opposite'],
    [/بالاتر از/g, 'Above'],
    [/نرسیده به/g, 'Near'],
    [/بعد از/g, 'After'],
    [/ابتدای/g, 'Entrance of'],
    [/ساختمان/g, 'Bldg.'],
    [/مجتمع/g, 'Complex'],
    [/جنوبی/g, 'South'],
    [/شمالی/g, 'North'],
    [/شرقی/g, 'East'],
    [/غربی/g, 'West'],
    [/همکف/g, 'Ground']
  ];
  for (const [re, rep] of replacements) {
    raw = raw.replace(re, rep);
  }
  return transliteratePersianToLatin(raw);
}

function normalizeTitleKey(title: string): string {
  return toLatinDigits(title)
    .replace(/[\u064b-\u065f\u0670\u200c\u200f]/g, '')
    .replace(/[ي]/g, 'ی')
    .replace(/[ك]/g, 'ک')
    .replace(/[أإ]/g, 'ا')
    .replace(/[،,]/g, '،')
    .replace(/\s+/g, ' ')
    .trim();
}

export function getExhibitionTitleEn(exhibition?: {
  eventId?: number;
  title?: string;
  titleEn?: string;
} | null): string {
  if (!exhibition) return '';
  if (exhibition.titleEn && !/[\u0600-\u06FF]/.test(exhibition.titleEn)) {
    return exhibition.titleEn.trim();
  }
  if (exhibition.eventId !== undefined && EXHIBITION_TITLE_EN_BY_ID[exhibition.eventId] !== undefined) {
    return EXHIBITION_TITLE_EN_BY_ID[exhibition.eventId];
  }
  const raw = (exhibition.title || '').trim();
  if (!raw) return 'Current Exhibition';
  if (!/[\u0600-\u06FF]/.test(raw)) return raw;

  const key = normalizeTitleKey(raw);
  if (EXHIBITION_TITLE_EN_BY_FA[key]) return EXHIBITION_TITLE_EN_BY_FA[key];
  if (EXHIBITION_TITLE_EN_BY_FA[raw]) return EXHIBITION_TITLE_EN_BY_FA[raw];

  if (raw.startsWith('نمایشگاه آثار')) {
    const rest = raw.replace(/^نمایشگاه آثار\s*/, '').trim();
    return `Works by ${formatArtistNameEn(rest)}`;
  }
  if (raw.startsWith('نمایشگاه گروهی')) return 'Group Exhibition';
  if (raw.startsWith('نمایشگاه انفرادی')) return 'Solo Exhibition';

  return transliteratePersianToLatin(raw);
}

function formatSingleArtistPartEn(part: string): string {
  const norm = part.replace(/[ي]/g, 'ی').replace(/[ك]/g, 'ک').trim();
  if (!norm) return '';
  if (ARTIST_NAME_EN_MAP[part]) return ARTIST_NAME_EN_MAP[part];
  if (ARTIST_NAME_EN_MAP[norm]) return ARTIST_NAME_EN_MAP[norm];
  const noZwnjSpace = norm.replace(/\u200c/g, ' ');
  const noZwnjJoin = norm.replace(/\u200c/g, '');
  for (const [k, v] of Object.entries(ARTIST_NAME_EN_MAP)) {
    const kSpace = k.replace(/\u200c/g, ' ');
    const kJoin = k.replace(/\u200c/g, '');
    if (kSpace === noZwnjSpace || kJoin === noZwnjJoin) return v;
  }
  return transliteratePersianToLatin(part);
}

export function formatArtistNameEn(artist?: string | null, artistEn?: string | null): string {
  const cleanedFa = (artist || '').trim().replace(/[/\\]+$/, '').trim();
  const isCurated = cleanedFa.startsWith('گردآوری:');
  const bodyFa = isCurated ? cleanedFa.replace(/^گردآوری:\s*/, '').trim() : cleanedFa;
  const faParts = bodyFa ? bodyFa.split(/[،,\/]+/).map((p) => p.trim()).filter(Boolean) : [];

  if (artistEn && !/[\u0600-\u06FF]/.test(artistEn)) {
    const rawEnParts = artistEn.split(/\s*,\s*/);
    const nonEmptyEn = rawEnParts.map((s) => s.trim()).filter(Boolean);
    const hasBlankSlot = rawEnParts.some((s) => !s.trim());
    if (!hasBlankSlot && nonEmptyEn.length > 0) {
      return nonEmptyEn.join(', ');
    }
    if (hasBlankSlot) {
      if (faParts.length === rawEnParts.length) {
        const merged = rawEnParts
          .map((enItem, idx) => enItem.trim() || formatSingleArtistPartEn(faParts[idx]))
          .filter(Boolean);
        if (merged.length > 0) {
          const joined = merged.join(', ');
          return isCurated ? `Curated by ${joined}` : joined;
        }
      }
      if (nonEmptyEn.length > 0 && faParts.length === 0) {
        return nonEmptyEn.join(', ');
      }
    }
  }

  if (!cleanedFa) return '';
  if (!/[\u0600-\u06FF]/.test(cleanedFa)) {
    return cleanedFa
      .split(/\s*,\s*/)
      .map((s) => s.trim())
      .filter(Boolean)
      .join(', ');
  }

  if (cleanedFa === 'نمایشگاه انفرادی') return 'Solo Exhibition';
  if (cleanedFa === 'نمایشگاه گروهی') return 'Group Exhibition';
  if (cleanedFa.startsWith('نمایشگاه گروهی نقاشی')) return 'Group Painting Exhibition';
  if (cleanedFa.startsWith('نمایشگاه گروهی عکس')) return 'Group Photography Exhibition';
  if (cleanedFa.startsWith('نمایشگاه گروهی مجسمه')) return 'Group Sculpture Exhibition';
  if (cleanedFa.startsWith('نمایشگاه گروهی')) return 'Group Exhibition';

  const translated = faParts.map(formatSingleArtistPartEn).filter(Boolean);
  const joined = translated.join(', ');
  return isCurated ? `Curated by ${joined}` : joined;
}

export function getExhibitionMediumEn(
  title?: string,
  artist?: string,
  type?: string,
  eventId?: number | string,
  customMedium?: string,
  customMediumEn?: string
): string {
  if (customMediumEn && !/[\u0600-\u06FF]/.test(customMediumEn)) {
    return customMediumEn.trim();
  }
  const faMed = getExhibitionMedium(title, artist, type, eventId, customMedium);
  return MEDIUM_FA_TO_EN[faMed] || 'Visual Arts';
}

export function getRoadRouteLabelEn(label: string): string {
  return ROAD_ROUTE_LABEL_EN_MAP[label] || transliteratePersianToLatin(label);
}

export function getNeighborhoodEn(neighborhood?: string, neighborhoodFa?: string): string {
  if (neighborhood && !/[\u0600-\u06FF]/.test(neighborhood)) {
    return neighborhood;
  }
  if (neighborhoodFa && ROAD_ROUTE_LABEL_EN_MAP[neighborhoodFa]) {
    return ROAD_ROUTE_LABEL_EN_MAP[neighborhoodFa];
  }
  if (neighborhood && ROAD_ROUTE_LABEL_EN_MAP[neighborhood]) {
    return ROAD_ROUTE_LABEL_EN_MAP[neighborhood];
  }
  return 'Tehran';
}

export function normalizeOriginNameForLocale(
  origin?: { name: string; lat: number; lng: number; type?: string } | null,
  isEn: boolean = false
): string {
  if (!origin) return '';
  if (origin.type === 'gps' || origin.name.includes('GPS') || origin.name.includes('موقعیت فعلی')) {
    return isEn ? 'Your Location (GPS)' : 'موقعیت فعلی شما (GPS)';
  }
  const source = isEn ? TEHRAN_START_HUBS_EN : TEHRAN_START_HUBS;
  const matched = source.find(
    (h) =>
      h.label === origin.name ||
      (Math.abs(h.lat - origin.lat) < 0.002 && Math.abs(h.lng - origin.lng) < 0.002)
  );
  if (matched) return matched.label;
  return isEn ? transliteratePersianToLatin(origin.name) : origin.name;
}
