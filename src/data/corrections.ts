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
