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
  /** '' removes a link that leads nowhere. */
  instagram?: string;
}

export interface ExhibitionCorrection {
  artist?: string;
  artistEn?: string;
  title?: string;
  titleEn?: string;
  type?: string;
  /** Opening-day hours as the gallery published them (not the weekly visiting hours). */
  openingHours?: string;
  /** A show held outside the gallery's own space: used while this show is the gallery's current one. */
  venue?: { addressFa: string; lat: number; lng: number };
}

export const GALLERY_CORRECTIONS: Record<number, GalleryCorrection> = {
  // Instagram links that lead to no page (checked on Instagram 10 Dey); 1014's account is an
  // unrelated one, silent since 2023.
  103: { instagram: '' },
  127: { instagram: '' },
  1008: { instagram: '' },
  1014: { instagram: '' },
  // Outsider Inn: the source has no address and the gallery publishes none (darz «ثبت نشده», its own
  // Instagram bio and opening post, checked 12 Dey). An older directory address does not match the map point.
  891459: { addressFa: 'تهران، محل دقیق اعلام نشده' },
  // Openings of 4 Dey 1405: the feed's address differs from the gallery's own post or poster.
  // ARTchive, instagram.com/artchive.art/p/DhS-_JYiuGk (checked 4 Dey); map point of «فرخنده» from OpenStreetMap.
  1033: { addressFa: 'تهران، الهیه، خیابان خزر شمالی، بن‌بست فرخنده، پلاک ۷، واحد ۱', lat: 35.7902, lng: 51.4343 },
  // Poster: the plate number is missing from the feed.
  390: { addressFa: 'تهران، ولیعصر، بالاتر از پارک‌وی، خیابان فیاضی، خیابان دکتر حسابی، پلاک ۳۰' },
  // Poster: «کوچه دلاویز», not «خیابان».
  467: { addressFa: 'تهران، میرزای شیرازی شمالی، کوچه دلاویز، پلاک ۱۸' },
  // Poster: third floor.
  485: { addressFa: 'تهران، شریعتی، نرسیده به میدان قدس، کوچه ماهروزاده، پلاک ۱۱، طبقه سوم' },
  // Poster: «خیابان پنجم», not «کوچه پنجم».
  23: { addressFa: 'تهران، خیابان مطهری، کوه نور، خیابان پنجم، پلاک ۸' },
  // Gallery's own post: unit 2.
  1003: { addressFa: 'تهران، خیابان کریمخان، سنایی، میدان سنایی، کوچه دوازدهم، پلاک ۱۳، واحد ۲' },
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
  // Poster of «مَرتون» (checked 10 Dey): the feed lists no artist.
  21798: { artist: 'سارا گلستانی', artistEn: 'Sara Golestani', type: 'نمایشگاه انفرادی' },
  // Opening 11 Dey: the announced record says only «نمایشگاه انفرادی»; name from the darz record of the same show.
  21808: { title: 'امتداد یک امکان', artist: 'بهارک کشانی', artistEn: 'Baharak Keshani', type: 'نمایشگاه انفرادی' },
  // Posters of the 11 Dey 1405 openings (checked 10 Dey): Shirin prints «جمعه‌ها: ۱۶ - ۲۰» for both
  // spaces, and the Ev poster reads «امتداد یک امکان» (the feeds say «مکان», under two ids).
  21806: { openingHours: '16 الی 20' },
  21807: { openingHours: '16 الی 20' },
  [-217446]: { title: 'امتداد یک امکان' },
  // Opening day, 4 Dey 1405: hours from each gallery's poster or own post (checked 4 Dey);
  // the feed had other hours for these shows.
  21772: { openingHours: '16 الی 22' },
  21773: { openingHours: '16 الی 20' },
  21776: { openingHours: '16 الی 20' },
  21775: { openingHours: '16 الی 20' },
  21797: { openingHours: '16 الی 20' },
  21801: { openingHours: '16 الی 21' },
  21796: { openingHours: '17 الی 21' },
  21782: { openingHours: '16 الی 21' },
  21792: { openingHours: '16 الی 20' },
  21786: { openingHours: '15 الی 18' },
  21793: { openingHours: '14 الی 20' },
  // این/جا, «هَزار»: held at باغ‌موزه نگارستان (instagram.com/p/DhSHgXiMC5N), map point from OpenStreetMap.
  [-303970]: {
    venue: {
      addressFa: 'تهران، میدان بهارستان، خیابان دانش‌سرا، خیابان شریعتمدار رفیع، باغ‌موزه نگارستان',
      lat: 35.6945,
      lng: 51.4328,
    },
  },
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
  18: hours(H(11), H(19), [MON], [16, 20], { checked: '2026-12-31' }), // Instagram bio
  35: hours(H(11), H(19), [MON], [16, 20], { checked: '2026-12-31' }), // Shirin II, same venue: poster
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
