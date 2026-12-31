import {
  TrafficCondition,
  TrafficConfig,
  ExhibitionStatusInfo,
  StartLocationHub,
  TEHRAN_START_HUBS,
  getExhibitionMedium,
  parsePersianDateToScore,
  parsePersianEndDateToScore,
  getTodayPersianScore,
  formatGalleryAddress,
  closingLimitScore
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

/**
 * International phone format for /en visitors: "02188803356" -> "+98 21 8880 3356",
 * "09121234567" -> "+98 912 123 4567". Anything unrecognised is returned as Latin digits.
 */
export function formatPhoneEn(raw?: string | null): string {
  const latin = toLatinDigits(raw || '').trim();
  const digits = latin.replace(/\D/g, '');
  let national = '';
  if (digits.startsWith('0098')) national = digits.slice(4);
  else if (digits.startsWith('98') && digits.length >= 12) national = digits.slice(2);
  else if (digits.startsWith('0')) national = digits.slice(1);
  else return latin;
  if (/^21\d{8}$/.test(national)) return `+98 21 ${national.slice(2, 6)} ${national.slice(6)}`;
  if (/^9\d{9}$/.test(national)) return `+98 ${national.slice(0, 3)} ${national.slice(3, 6)} ${national.slice(6)}`;
  return latin;
}

/** International dialling form for tel: links ("+982188803356"), or the raw value if unknown. */
export function phoneHrefE164(raw?: string | null): string {
  const pretty = formatPhoneEn(raw);
  return pretty.startsWith('+98') ? pretty.replace(/\s+/g, '') : toLatinDigits(raw || '').trim();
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
  const latin = toLatinDigits(raw).replace(/(\d{1,2}:\d{2}):\d{2}/g, '$1');
  const re = /(?<![\d:])(\d{1,2})(?::(\d{2}))?\s*(?:الی|تا|-|–|—|to)\s*(\d{1,2})(?::(\d{2}))?/gi;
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
  const isClosingSoon = !isClosingToday && endScore > todayScore && endScore <= closingLimitScore();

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

  // A gallery with no current show falls back to its last one; never call a finished show «Ongoing».
  if (isExpired) {
    return {
      isThisWeek: false,
      isExpired: true,
      isClosingToday: false,
      isClosingSoon: false,
      statusBadge: endG ? `Ended (${endG.formattedShort})` : 'Ended',
      badgeType: 'ended',
      closingLabel: endG ? `Ended ${endG.formattedShort}` : undefined
    };
  }

  if (openScore >= todayScore || (isThisWeek && !isClosingToday && !isClosingSoon)) {
    return {
      isThisWeek,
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
 * Common Persian words and name parts, spelled the way they are usually written in English.
 * Persian script drops short vowels, so letter-by-letter output ("Mjidi", "Mntghh") is unreadable;
 * these cover the frequent cases and the heuristic below handles the rest.
 */
const COMMON_WORDS_EN: Record<string, string> = {
  به: 'be', و: '&', از: 'az', در: 'dar', با: 'ba', تا: 'ta', بی: 'bi', هر: 'har', این: 'in', آن: 'an',
  انتخاب: 'Entekhab', منطقه: 'Mantagheh', منطقهی: 'Mantaghe-ye', آزاد: 'Azad', نمایشگاه: 'Exhibition',
  گروهی: 'Group', انفرادی: 'Solo', آثار: 'Works', تهران: 'Tehran', خیابان: 'St.', کوچه: 'Alley',
  میدان: 'Sq.', پلاک: 'No.', گالری: 'Gallery', نگارخانه: 'Gallery', هنر: 'Honar', هنری: 'Art',
  محمد: 'Mohammad', علی: 'Ali', حسین: 'Hossein', حسن: 'Hassan', رضا: 'Reza', مهدی: 'Mehdi',
  احمد: 'Ahmad', محمود: 'Mahmoud', مصطفی: 'Mostafa', مرتضی: 'Morteza', مجتبی: 'Mojtaba',
  امین: 'Amin', امیر: 'Amir', سعید: 'Saeed', مجید: 'Majid', حمید: 'Hamid', فرزاد: 'Farzad',
  فرهاد: 'Farhad', بهرام: 'Bahram', بهمن: 'Bahman', کاوه: 'Kaveh', بابک: 'Babak', سینا: 'Sina',
  پویا: 'Pouya', نیما: 'Nima', آرش: 'Arash', افشین: 'Afshin', شهرام: 'Shahram', کامران: 'Kamran',
  جواد: 'Javad', جعفر: 'Jafar', ابراهیم: 'Ebrahim', اسماعیل: 'Esmaeil', یوسف: 'Yousef',
  سیامک: 'Siamak', سهراب: 'Sohrab', کیوان: 'Keyvan', پیمان: 'Peyman', شاهین: 'Shahin',
  مریم: 'Maryam', زهرا: 'Zahra', فاطمه: 'Fatemeh', مرضیه: 'Marzieh', معصومه: 'Masoumeh',
  سارا: 'Sara', سارہ: 'Sara', نسرین: 'Nasrin', شیرین: 'Shirin', لیلا: 'Leila', لیلی: 'Leili',
  نازنین: 'Nazanin', الهام: 'Elham', الهه: 'Elaheh', مینا: 'Mina', نگار: 'Negar', نیلوفر: 'Niloufar',
  سمیرا: 'Samira', سمانه: 'Samaneh', سحر: 'Sahar', ندا: 'Neda', آزاده: 'Azadeh', پریسا: 'Parisa',
  پرستو: 'Parastoo', هانیه: 'Hanieh', حوریه: 'Hourieh', سوده: 'Soudeh', شکر: 'Shekar', فرشته: 'Fereshteh',
  مهسا: 'Mahsa', مهتاب: 'Mahtab', مهناز: 'Mahnaz', ساناز: 'Sanaz', غزل: 'Ghazal', یاسمن: 'Yasaman',
  طاهره: 'Tahereh', زینب: 'Zeinab', کیمیا: 'Kimia', آیدا: 'Aida', رویا: 'Roya', شیما: 'Shima',
  باقری: 'Bagheri', رسولی: 'Rasouli', مجیدی: 'Majidi', بهرامی: 'Bahrami', فتاحی: 'Fattahi',
  حسینی: 'Hosseini', محمدی: 'Mohammadi', احمدی: 'Ahmadi', رضایی: 'Rezaei', کریمی: 'Karimi',
  موسوی: 'Mousavi', جعفری: 'Jafari', رحیمی: 'Rahimi', کاظمی: 'Kazemi', هاشمی: 'Hashemi',
  صادقی: 'Sadeghi', قاسمی: 'Ghasemi', عباسی: 'Abbasi', نوری: 'Nouri', طاهری: 'Taheri',
  سعدیپور: 'Sadipour', یارعلی: 'Yarali', تیرتاش: 'Tirtash', گرگانی: 'Gorgani', شعیب: 'Shoaib',
  مطهری: 'Motahari', کریمخان: 'Karimkhan', ولیعصر: 'Valiasr', انقلاب: 'Enghelab', شریعتی: 'Shariati',
  الهیه: 'Elahiyeh', نیاوران: 'Niavaran', حافظ: 'Hafez', سنایی: 'Sanai', سنائی: 'Sanai', میرداماد: 'Mirdamad',
  ونک: 'Vanak', جردن: 'Jordan', پاسداران: 'Pasdaran', زعفرانیه: 'Zafaraniyeh', فجر: 'Fajr', جم: 'Jam',
  ویلا: 'Villa', طالقانی: 'Taleghani', بهشتی: 'Beheshti', مفتح: 'Mofatteh', فاطمی: 'Fatemi', ظفر: 'Zafar',
  زاده: 'zadeh', پور: 'pour', نژاد: 'nejad', سید: 'Seyed', سیده: 'Seyedeh'
};

const PERSIAN_VOWEL_OUT = /^(a|e|i|o|u|oo|ou)$/;

function transliterateWord(word: string, charMap: Record<string, string>): string {
  const plain = word.replace(/\u200c/g, '');
  if (COMMON_WORDS_EN[word]) return COMMON_WORDS_EN[word];
  if (COMMON_WORDS_EN[plain]) return COMMON_WORDS_EN[plain];

  // Known suffixes on a known stem: «حسین‌زاده» -> Hosseinzadeh, «علی‌پور» -> Alipour
  for (const suffix of ['زاده', 'پور', 'نژاد', 'ی']) {
    if (plain.length > suffix.length + 1 && plain.endsWith(suffix)) {
      const stem = plain.slice(0, -suffix.length);
      if (COMMON_WORDS_EN[stem] && suffix !== 'ی') return COMMON_WORDS_EN[stem] + COMMON_WORDS_EN[suffix];
    }
  }

  const units: string[] = [];
  for (let i = 0; i < plain.length; i++) {
    const ch = plain[i];
    if (i === 0 && (ch === 'ا' || ch === 'آ')) { units.push('a'); continue; }
    if (i === 0 && ch === 'ع') { units.push('a'); continue; }
    const prev = plain[i - 1];
    const next = plain[i + 1];
    if (ch === 'و') {
      if (i === 0 || prev === 'ا' || prev === 'آ' || next === 'ا') units.push('v');
      else units.push(i < plain.length - 1 ? 'ou' : 'o');
      continue;
    }
    if (ch === 'ی') {
      units.push(i === 0 || ((prev === 'ا' || prev === 'و') && next) ? 'y' : 'i');
      continue;
    }
    if (ch === 'ه' && i === plain.length - 1 && i > 0) {
      units.push('اوی'.includes(prev) ? 'h' : 'eh');
      continue;
    }
    units.push(charMap[ch] !== undefined ? charMap[ch] : ch);
  }

  // Short vowels are not written: insert one where consonants pile up.
  const isVowel = (u: string) => PERSIAN_VOWEL_OUT.test(u) || u === 'eh';
  let out = '';
  let run = 0; // consonants since the last vowel
  units.forEach((u, idx) => {
    if (!u) return;
    if (isVowel(u)) {
      run = 0;
      out += u;
      return;
    }
    // word-initial cluster (C C...) or a third consonant in a row gets a short "a"
    if ((idx === 1 && run === 1) || run >= 2) {
      out += 'a';
      run = 0;
    }
    out += u;
    run += 1;
  });
  return out.charAt(0).toUpperCase() + out.slice(1);
}

/**
 * Clean Persian-to-Latin phonetic transliterator for fallback names, titles & streets.
 * Ensures zero Persian/Arabic characters ever leak into the /en UI.
 */
export function transliteratePersianToLatin(input: string): string {
  if (!input) return '';
  let text = toLatinDigits(input)
    .replace(/[\u200f\u200e\u202a-\u202e\u064b-\u065f\u0670]/g, '')
    .replace(/[ي]/g, 'ی')
    .replace(/[ك]/g, 'ک')
    .replace(/[ة]/g, 'ه')
    .replace(/[أإ]/g, 'ا');

  if (!/[\u0600-\u06FF]/.test(text)) return text.replace(/\s+/g, ' ').trim();

  const charMap: Record<string, string> = {
    ا: 'a', آ: 'a', ب: 'b', پ: 'p', ت: 't', ث: 's', ج: 'j', چ: 'ch', ح: 'h', خ: 'kh', د: 'd',
    ذ: 'z', ر: 'r', ز: 'z', ژ: 'zh', س: 's', ش: 'sh', ص: 's', ض: 'z', ط: 't', ظ: 'z', ع: "'",
    غ: 'gh', ف: 'f', ق: 'gh', ک: 'k', گ: 'g', ل: 'l', م: 'm', ن: 'n', ه: 'h', ئ: 'y', ء: '',
    '،': ',', '؛': ';', '؟': '?', '«': '"', '»': '"'
  };

  text = text.replace(/[،؛؟«»]/g, (p) => ` ${p} `);
  const out = text.split(/\s+/).map((word) => {
    if (charMap[word] !== undefined && word.length === 1 && /[،؛؟«»]/.test(word)) return charMap[word];
    if (!/[\u0600-\u06FF]/.test(word)) return word;
    // keep surrounding punctuation, transliterate the letters
    const m = word.match(/^([^\u0600-\u06FF]*)([\s\S]*?)([^\u0600-\u06FF\u200c]*)$/);
    const [pre, core, post] = m ? [m[1], m[2], m[3]] : ['', word, ''];
    const parts = core.split('\u200c').filter(Boolean);
    const joinedKey = parts.join('');
    const res = COMMON_WORDS_EN[joinedKey] || COMMON_WORDS_EN[core]
      ? COMMON_WORDS_EN[joinedKey] || COMMON_WORDS_EN[core]
      : parts.map((p, i) => {
          const t = transliterateWord(p, charMap);
          return i === 0 ? t : t.toLowerCase();
        }).join('');
    return pre + res.replace(/'+$/, '') + post.replace(/[،]/g, ',');
  });

  return out
    .join(' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,;?])/g, '$1')
    .replace(/" (.*?) "/g, '"$1"')
    .trim();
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

  let raw = toLatinDigits(formatGalleryAddress(gallery.addressFa || gallery.address || ''))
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
    [/همکف/g, 'Ground'],
    [/وزرا/g, 'Vozara'],
    [/تقاطع/g, 'Junction of'],
    [/زنگ\s*(یک|1)/g, 'Bell 1'],
    [/غرفه/g, 'Booth']
  ];
  // «کوچه هفتم» → «7th Alley», «خیابان 19ام» → «19th St.»
  const ORDINALS: Record<string, number> = {
    اول: 1, دوم: 2, سوم: 3, چهارم: 4, پنجم: 5, ششم: 6, هفتم: 7, هشتم: 8, نهم: 9, دهم: 10,
    یازدهم: 11, دوازدهم: 12, سیزدهم: 13, چهاردهم: 14, پانزدهم: 15, شانزدهم: 16, هفدهم: 17, هجدهم: 18, هیجدهم: 18, نوزدهم: 19, بیستم: 20
  };
  const ordEn = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;
  raw = raw
    .replace(new RegExp(`(کوچه‌ی|کوچه|خیابان|بن‌بست)\\s+(${Object.keys(ORDINALS).join('|')})(?=[\\s،,(]|$)`, 'g'), (_m, kind, word) => `${ordEn(ORDINALS[word])} ${kind}`)
    .replace(/(کوچه‌ی|کوچه|خیابان)\s+(\d{1,2})\s*ام(?=[\s،,(]|$)/g, (_m, kind, n) => `${ordEn(Number(n))} ${kind}`)
    .replace(/(\d)(?=[\u0600-\u06FF])/g, '$1 ')
    .replace(/([\u0600-\u06FF])(?=\d)/g, '$1 ')
    .replace(/\(\s+/g, '(')
    .replace(/([^\s])\(/g, '$1 (');
  for (const [re, rep] of replacements) {
    raw = raw.replace(re, rep);
  }
  return transliteratePersianToLatin(raw);
}

// Spelling fixes for English titles that arrive misspelled from the sources.
const TITLE_EN_TYPOS: Array<[RegExp, string]> = [
  [/\bAssosiation\b/g, 'Association'],
  [/\bExhibtion\b/g, 'Exhibition'],
  [/\bNootebook\b/g, 'Notebook'],
  [/\bNo\.(\d)/g, 'No. $1']
];
const fixTitleEn = (t: string): string => TITLE_EN_TYPOS.reduce((acc, [re, rep]) => acc.replace(re, rep), t.trim());

let titleByNormKey: Map<string, string> | null = null;
const lookupTitleEn = (raw: string): string | undefined => {
  if (!titleByNormKey) {
    titleByNormKey = new Map(
      Object.entries(EXHIBITION_TITLE_EN_BY_FA).map(([k, v]) => [normalizeTitleKey(k), v])
    );
  }
  return titleByNormKey.get(normalizeTitleKey(raw));
};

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
    return fixTitleEn(exhibition.titleEn);
  }
  if (exhibition.eventId !== undefined && EXHIBITION_TITLE_EN_BY_ID[exhibition.eventId] !== undefined) {
    return EXHIBITION_TITLE_EN_BY_ID[exhibition.eventId];
  }
  const raw = (exhibition.title || '').trim();
  if (!raw) return 'Current Exhibition';
  if (!/[\u0600-\u06FF]/.test(raw)) return raw;

  const known = lookupTitleEn(raw);
  if (known) return known;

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

function formatArtistNameEnRaw(artist?: string | null, artistEn?: string | null): string {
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

  // Sources put «نمایشگاه انفرادی» in the artist field when the artist is unknown; it is not a name.
  if (cleanedFa === 'نمایشگاه انفرادی') return '';
  if (cleanedFa === 'نمایشگاه گروهی') return 'Group Exhibition';
  if (cleanedFa.startsWith('نمایشگاه گروهی نقاشی')) return 'Group Painting Exhibition';
  if (cleanedFa.startsWith('نمایشگاه گروهی عکس')) return 'Group Photography Exhibition';
  if (cleanedFa.startsWith('نمایشگاه گروهی مجسمه')) return 'Group Sculpture Exhibition';
  if (cleanedFa.startsWith('نمایشگاه گروهی')) return 'Group Exhibition';

  const translated = faParts.map(formatSingleArtistPartEn).filter(Boolean);
  const joined = translated.join(', ');
  return isCurated ? `Curated by ${joined}` : joined;
}

/** English artist list, with blank slots filled and repeated names removed. */
export function formatArtistNameEn(artist?: string | null, artistEn?: string | null): string {
  const raw = formatArtistNameEnRaw(artist, artistEn);
  const prefix = raw.startsWith('Curated by ') ? 'Curated by ' : '';
  const seen = new Set<string>();
  const names = raw
    .slice(prefix.length)
    .split(/\s*,\s*/)
    .map((n) => n.replace(/\s+/g, ' ').trim())
    .filter((n) => {
      const k = n.toLowerCase();
      if (!n || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  return prefix + names.join(', ');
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
  return MEDIUM_FA_TO_EN[faMed] || transliteratePersianToLatin(faMed);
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
