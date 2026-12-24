/**
 * Hand-checked corrections for records the scrapers get wrong. They are applied on what visitors see
 * (`applyDataCorrections`), so the next scraper run cannot undo them and the raw data stays as it came.
 * Each entry says where the right value was checked. Remove an entry once the source is fixed.
 */

export interface GalleryCorrection {
  nameFa?: string;
  name?: string;
  addressFa?: string;
  lat?: number;
  lng?: number;
  neighborhood?: string;
  neighborhoodFa?: string;
  hoursFa?: string;
}

export interface ExhibitionCorrection {
  artist?: string;
  artistEn?: string;
  titleEn?: string;
  type?: string;
}

export const GALLERY_CORRECTIONS: Record<number, GalleryCorrection> = {
  // «پروژه ۰۰۹۸۲۱» read like an internal code (bug report, 17 Azar 1405). Real name: 009821 Projects.
  406: { nameFa: 'گالری ۰۰۹۸۲۱ پراجکتس (خردمند)' },
  666: { nameFa: 'گالری ۰۰۹۸۲۱ پراجکتس (طبقه دوم)' },
  // Vast Gallery: galleryinfo.ir/Gallery/fa/997 gives Noufel-Loshato, Henry Corbin St. No. 6 & 8, 16-20.
  // Our record had an Elahiyeh address, so the same show appeared twice in two places.
  997: {
    addressFa: 'تهران، خیابان نوفل‌لوشاتو، خیابان هانری کوربن، پلاک ۶ و ۸',
    lat: 35.697984289,
    lng: 51.408176958,
    neighborhood: 'Downtown, Enghelab & Amirabad',
    neighborhoodFa: 'مرکز، انقلاب و امیرآباد',
    hoursFa: '۱۶ - ۲۰'
  }
};

export const EXHIBITION_CORRECTIONS: Record<number, ExhibitionCorrection> = {
  // shamis.gallery/inward-recursion (checked 22 Azar 1405): group show, curator Mozhdeh Rezaei, 22 artists.
  // The feed leaves the artist as the type («نمایشگاه گروهی»), so the daily data audit failed on it.
  [-615175]: { artist: 'گردآوری: مژده رضایی', artistEn: 'Curated by Mozhdeh Rezaei' },
  // Poster: «نمایشگاه نقاشی‌های هدیه سروری» / Hedieh Soroori. galleryinfo leaves the artist empty.
  21708: { artist: 'هدیه سروری', artistEn: 'Hedieh Soroori', titleEn: 'In the Absence of Gods', type: 'نمایشگاه انفرادی نقاشی' },
  // Poster: «مینا قمری» / Mina Ghamari, «The Seat Game».
  21668: { artist: 'مینا قمری', artistEn: 'Mina Ghamari', titleEn: 'The Seat Game' },
  // galleryinfo: «گردآوری: امیر راد», a group annual.
  21663: { artist: 'گردآوری: امیر راد', artistEn: 'Curated by Amir Rad', type: 'نمایشگاه گروهی' },
  // galleryinfo has two blank slots in the English artist list.
  21701: {
    titleEn: 'First, the Word',
    artistEn:
      'Amirshahrokh Faryoosefi, Ahmad Mazadi, Alireza Eskandari, Alireza Sadatmand, Azim Fallah, Mahya Toloukian, Omid Khakbaz, Hossein Shirazi, Hossein Bahrami, Hossein Ehsaei, Ali Zandi Shafagh, Kazem Khorasani, Amin Ashrafian, Barbod Yazdani, Marjan Vanaki, Amirhossein Ghoochibeig'
  },
  21689: { titleEn: 'Tonality of the Fist' },
  // Poster (Iwan Gallery): «TRAUMA / تروما», Hamid Fateh. The site showed the transliteration «Tarouma».
  21688: { artist: 'حمید فاتح', artistEn: 'Hamid Fateh', titleEn: 'Trauma' },
  21667: { artistEn: 'Mahshad Safavi' },
  21670: { artistEn: 'Ilgar Rahimi' },
  // Poster (Javid Gallery): «Revision / واخوانی», «Narges Sheykhi».
  21704: { artistEn: 'Narges Sheykhi', titleEn: 'Revision' },
  // Poster (Ehsan, group show of 11 artists): «برگزارکننده: پوریا حیدری». galleryinfo leaves the artist empty.
  21728: { artist: 'برگزارکننده: پوریا حیدری', artistEn: 'Organized by Pouria Heidari', type: 'نمایشگاه گروهی هنرهای تجسمی' },
  // Poster (Naghsh-e Negar): «چهارمین نمایشگاه گروهی خط و تجربه‌های ساختارشکنانه», «استاد راهنما: مهدی فریمانی».
  21733: { artist: 'استاد راهنما: مهدی فریمانی', artistEn: 'Supervised by Mehdi Farimani', type: 'نمایشگاه گروهی خوشنویسی' }
};

/**
 * Visiting hours and weekly closed days, read by hand from each gallery's own page or poster.
 * Days are Saturday = 0 … Friday = 6. `checked` is the day of the check; after 60 days the hours are
 * shown as «تأیید نشده» again. A gallery that is not listed here is always «تأیید نشده».
 * Sheet of record: «آرت‌گشت — کانال‌ها و پیام‌های جذب», tab «۳ دی - ساعت‌ها».
 */
export interface GalleryHours {
  /** [open, close] in minutes after midnight, one entry per weekday; null = closed. */
  week: ([number, number] | null)[];
  /** Set when the gallery states hours but not its closed day: no open/closed status then. */
  closedDayUnknown?: boolean;
  byAppointment?: boolean;
  checked: string;
}

const SAT = 0, SUN = 1, MON = 2, TUE = 3, WED = 4, THU = 5, FRI = 6;
const H = (h: number, m = 0) => h * 60 + m;

function hours(open: number, close: number, closed: number[] = [], friday?: [number, number], extra: Partial<GalleryHours> = {}): GalleryHours {
  const week = [SAT, SUN, MON, TUE, WED, THU, FRI].map((d): [number, number] | null =>
    closed.includes(d) ? null : d === FRI && friday ? [H(friday[0]), H(friday[1])] : [open, close]
  );
  return { week, checked: '2026-12-24', ...extra };
}

const IWAN = hours(H(16), H(20), [SAT]);

export const GALLERY_HOURS: Record<number, GalleryHours> = {
  193: IWAN,
  470: IWAN,
  443: hours(H(14), H(19), [SAT, SUN], [16, 20]),
  497: hours(H(15), H(20), [SAT], [16, 20]),
  834: hours(H(16), H(20), [SAT]),
  1026: hours(H(16), H(20), [SUN]),
  523317: hours(H(15), H(19), [SUN], [16, 20]),
  24: hours(H(11), H(19), [], [16, 20]),
  65: hours(H(12), H(20), [SAT, SUN], [16, 20]),
  196: hours(H(9), H(21)),
  938: hours(H(16), H(20), [MON]),
  405: hours(H(14), H(20), [SAT]),
  429: hours(H(16), H(20), [SAT, SUN]),
  752: hours(H(16), H(20), [], undefined, { closedDayUnknown: true }),
  1007: hours(H(13), H(20), [SAT], [16, 20]),
  226: hours(H(11), H(19), [MON], [16, 20]),
  1032: hours(H(16), H(20), [SAT, SUN]),
  487: hours(H(12), H(20), [SAT, SUN], [16, 20]),
  468: hours(H(12), H(20), [SAT, SUN], [16, 20], { byAppointment: true }),
  301: hours(H(12), H(20), [MON], [15, 20]),
  162: hours(H(11), H(20, 30), [], [16, 21]),
  212: hours(H(16), H(20), [SAT, SUN, WED]),
  28: hours(H(11), H(19), [SAT, SUN], [16, 20], { byAppointment: true }),
  1013: hours(H(14), H(20), [MON]),
  549225: hours(H(17), H(22), [SUN])
};
