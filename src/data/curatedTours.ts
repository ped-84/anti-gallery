import { isClosedToday } from '../utils/galleryHours';
import { CuratedTour, Gallery } from '../types/gallery';
import { parsePersianDateToScore, isThisWeekOpening, isExhibitionExpired, latestOpeningScore, isNotYetOpen, openingNight, getTodayPersianScore } from '../utils/persianUtils';
import { getRoadRouteLabelEn } from '../utils/englishUtils';
import { getCuratedRoadRoutes, RoadRoute } from '../utils/roadLayout';
import { Locale } from '../i18n/LocaleContext';

export type CuratedTourFilterMode = 'openings-only' | 'all-active';

export interface PersianCuratedTour extends CuratedTour {
  titleFa: string;
  subtitleFa: string;
  descriptionFa: string;
  neighborhoodFa: string;
  themeColor: 'darkblue' | 'orange' | 'softblue' | 'gray';
  isOpeningThisWeek?: boolean;
  maxHopKm?: number;
}

/**
 * 1. Tight Curated Tours: STRICTLY OPENINGS THIS WEEK (یا امروز)
 * All consecutive inter-gallery hops are strictly <= 1.3 km (well below 2.2 km limit).
 * No distant outliers across highways or distant districts!
 */
export const PERSIAN_OPENING_TOURS: PersianCuratedTour[] = [
  {
    id: 'openings-karimkhan',
    title: 'Karimkhan Contemporary Openings Circuit',
    subtitle: 'This Week Openings in Karimkhan',
    city: 'Tehran',
    neighborhood: 'Karimkhan & Center',
    titleFa: 'گذر افتتاحیه‌های کریم‌خان',
    subtitleFa: 'افتتاحیه این هفته در سنایی و خردمند',
    neighborhoodFa: 'کریم‌خان و سنایی',
    themeColor: 'darkblue',
    isOpeningThisWeek: true,
    galleryIds: [406, 65, 443, 24, 120, 301], // 009821, O, Ev, Homa, Dena, Etemad 1
    description:
      'A compact walking tour of brand new exhibitions opening this week in historic Karimkhan, South Kheradmand, and Sanai streets (all within 450 meters).',
    descriptionFa:
      'پیاده‌روی کاملاً فشرده و پیوسته بین نگارخانه‌هایی که این هفته در محله خاطره‌انگیز کریم‌خان، خردمند و سنایی افتتاحیه دارند (گالری اُ، هما، اِو، ۰۰۹۸۲۱، دنا و اعتماد ۱).',
    estimatedHours: 2.5,
    maxHopKm: 0.45
  },
  {
    id: 'openings-beheshti',
    title: 'Beheshti & Motahari New Openings',
    subtitle: 'This Week Openings in Beheshti & Motahari',
    city: 'Tehran',
    neighborhood: 'Beheshti & Motahari',
    titleFa: 'مدار افتتاحیه‌های بهشتی و مطهری',
    subtitleFa: 'افتتاحیه این هفته در محور مطهری و بهشتی',
    neighborhoodFa: 'بهشتی و مطهری',
    themeColor: 'orange',
    isOpeningThisWeek: true,
    galleryIds: [938, 504, 937], // Bostan, Shar, Doost
    description:
      'Explore fresh solo and group exhibitions opening this week across Motahari, Larestan, and Ghaem Magham.',
    descriptionFa:
      'گشت پیاده و نزدیک بین گالری‌های دارای افتتاحیه تازه این هفته در خیابان مطهری، لارستان، قائم‌مقام و خرمشهر (گالری‌های بستان، شار و دوست).',
    estimatedHours: 2.0,
    maxHopKm: 1.08
  },
  {
    id: 'openings-elahiyeh',
    title: 'Elahiyeh & Fereshteh Openings Walk',
    subtitle: 'New Curations in Northern Tehran',
    city: 'Tehran',
    neighborhood: 'Elahiyeh & Fereshteh',
    titleFa: 'گشت افتتاحیه‌های الهیه و فرشته',
    subtitleFa: 'افتتاحیه این هفته در الهیه و فرشته',
    neighborhoodFa: 'الهیه و فرشته',
    themeColor: 'gray',
    isOpeningThisWeek: true,
    galleryIds: [5, 28, 997, 287], // Atbin, Dastan Basement, West, Queen
    description:
      'A refined tour visiting contemporary openings this week in Elahiyeh, Fereshteh, and Parkway.',
    descriptionFa:
      'مسیر پیاده‌روی نزدیک در نگارخانه‌های مدرن الهیه، فرشته و پارک‌وی با افتتاحیه‌های تازه این هفته (آتبین، زیرزمین دستان، وست و کوین).',
    estimatedHours: 2.0,
    maxHopKm: 0.85
  },
  {
    id: 'openings-vanak',
    title: 'Vanak & Khodami Contemporary Circuit',
    subtitle: 'Fresh Openings in Vanak & Zafar',
    city: 'Tehran',
    neighborhood: 'Vanak, Mirdamad & Zafar',
    titleFa: 'محور افتتاحیه‌های ونک و ظفر',
    subtitleFa: 'افتتاحیه این هفته در ونک و ظفر',
    neighborhoodFa: 'ونک، میرداماد و ظفر',
    themeColor: 'darkblue',
    isOpeningThisWeek: true,
    galleryIds: [551, 1026, 1008], // Parallel Circuit, Zhour-A, Mirana
    description:
      'A focused gallery walk covering newly opened exhibitions in Vanak, Seoul, and Sheikh Bahaei.',
    descriptionFa:
      'بازدید متمرکز از نگارخانه‌های دارای افتتاحیه جدید این هفته در محدوده ونک، خیابان سئول و شیخ بهایی (مدار موازی، ژورآ و میرانا).',
    estimatedHours: 2.0,
    maxHopKm: 1.30
  },
  {
    id: 'openings-museum-laleh',
    title: 'Museum & Laleh Park Cultural Circuit',
    subtitle: 'Contemporary Museum & Laleh Openings',
    city: 'Tehran',
    neighborhood: 'Downtown, Enghelab & Amirabad',
    titleFa: 'مسیر خودرویی پارک لاله و کشاورز',
    subtitleFa: 'افتتاحیه این هفته در پارک لاله و کشاورز (مسیر سواره)',
    neighborhoodFa: 'کارگر شمالی، پارک لاله و کشاورز',
    themeColor: 'softblue',
    isOpeningThisWeek: true,
    galleryIds: [1014, 90], // Gallery 33, Zhinous
    description:
      'A cultural tour visiting new exhibition openings in Amirabad, Keshavarz, and Fatemi (recommended by car or taxi due to distance).',
    descriptionFa:
      'گشت فرهنگی در حاشیه امیرآباد، فاطمی و بلوار کشاورز برای بازدید از افتتاحیه‌های نگارخانه ۳۳ و ژینوس (توصیه به استفاده از خودرو یا تاکسی به علت فاصله ۱.۶ کیلومتری).',
    estimatedHours: 1.5,
    maxHopKm: 1.61
  },
  {
    id: 'openings-niavaran',
    title: 'Niavaran & Farmanieh Driving Circuit',
    subtitle: 'Driving Circuit in Northern Tehran',
    city: 'Tehran',
    neighborhood: 'North Tehran & Niavaran',
    titleFa: 'گشت خودرویی نیاوران و فرمانیه',
    subtitleFa: 'افتتاحیه این هفته در نیاوران و دروس (مسیر سواره)',
    neighborhoodFa: 'نیاوران و شمال تهران',
    themeColor: 'orange',
    isOpeningThisWeek: true,
    galleryIds: [834, 429], // Yafteh, Shamis
    description:
      'A driving tour visiting contemporary exhibitions in northern galleries across Daroos and Farmanieh.',
    descriptionFa:
      'مسیر سواره برای بازدید از نگارخانه‌های دارای افتتاحیه جدید این هفته در دروس و فرمانیه (گالری یافته و گالری شمیس با خودرو - نامناسب برای پیاده‌روی به علت گذر از بزرگراه صدر).',
    estimatedHours: 2.0,
    maxHopKm: 3.50
  }
];

/**
 * 2. Tight Curated Tours: ALL OPEN & ACTIVE EXHIBITIONS
 * Includes both new openings AND open active exhibitions that bridge routes seamlessly!
 * Every consecutive hop is strictly <= 0.85 km!
 */
export const PERSIAN_ACTIVE_TOURS: PersianCuratedTour[] = [
  {
    id: 'active-sanai-hub',
    title: 'Sanai, Hosseini & Kheradmand Art Trail',
    subtitle: '6 Premier Galleries in the Cultural Core',
    city: 'Tehran',
    neighborhood: 'Karimkhan & Center',
    titleFa: 'گذر طلایی سنایی، حسینی و خردمند',
    subtitleFa: 'اُ، هما، اِو، ۰۰۹۸۲۱، دنا و اعتماد',
    neighborhoodFa: 'سنایی، حسینی و خردمند',
    themeColor: 'darkblue',
    isOpeningThisWeek: false,
    galleryIds: [406, 65, 443, 24, 120, 301], // 009821, O, Ev, Homa, Dena, Etemad 1
    description:
      'Six premier active galleries along Sanai, Hosseini, and North Kheradmand streets, all within walking distance under 350 meters.',
    descriptionFa:
      'پیاده‌روی استثنایی ۶ گالری شاخص در قلب فرهنگی سنایی و خردمند شامل گالری اُ، گالری هما، گالری اِو، پروژه‌های ۰۰۹۸۲۱، گالری دنا و گالری اعتماد ۱.',
    estimatedHours: 3.0,
    maxHopKm: 0.21
  },
  {
    id: 'active-kheradmand-corridor',
    title: 'Kheradmand & Karimkhan Corridor',
    subtitle: 'Premier Contemporary Art in Kheradmand',
    city: 'Tehran',
    neighborhood: 'Karimkhan & Center',
    titleFa: 'محور خردمند، کریم‌خان و هفت‌تیر',
    subtitleFa: '۰۰۹۸۲۱ خردمند، اِو، ثالث و اعتماد',
    neighborhoodFa: 'خردمند و کریم‌خان',
    themeColor: 'orange',
    isOpeningThisWeek: false,
    galleryIds: [406, 443, 235, 301], // 009821 Kheradmand (active), Ev, Sales, Etemad 1
    description:
      'Four celebrated active galleries along Kheradmand, Karimkhan, and Haft-e Tir with max hop under 450 meters.',
    descriptionFa:
      'مسیر پیاده‌روی محبوب خیابان خردمند، کریم‌خان و میدان هفت‌تیر شامل گالری ۰۰۹۸۲۱ پراجکتس، گالری اِو، گالری ثالث و گالری اعتماد ۱ (فواصل زیر ۴۵۰ متر).',
    estimatedHours: 2.5,
    maxHopKm: 0.45
  },
  {
    id: 'active-vanak-corridor',
    title: 'Vanak, Khodami & Deh-Vanak Corridor',
    subtitle: 'Continuous Art Trail in Vanak',
    city: 'Tehran',
    neighborhood: 'Vanak, Mirdamad & Zafar',
    titleFa: 'محور هنر ونک، خدامی و ده ونک',
    subtitleFa: 'والی، مدار موازی (میان‌راه) و ژورآ',
    neighborhoodFa: 'ونک و شیخ بهایی',
    themeColor: 'softblue',
    isOpeningThisWeek: false,
    galleryIds: [26, 551, 1026], // Vali Gallery, Parallel Circuit Gallery (middle), Zhour-A Gallery
    description:
      'A continuous 3-gallery art trail connecting Vali Gallery, Parallel Circuit (in the middle), and Zhour-A with max hop under 680 meters.',
    descriptionFa:
      'مسیر پیوسته و جذاب در ونک که گالری والی، گالری مدار موازی (دقیقاً در میانه راه در سئول/خدامی) و گالری ژورآ را با فواصل کمتر از ۶۸۰ متر به هم متصل می‌کند.',
    estimatedHours: 2.0,
    maxHopKm: 0.68
  },
  {
    id: 'active-fereshteh-sam',
    title: 'Fereshteh & Sam Center Golden Square',
    subtitle: 'Premier Contemporary Art in Fereshteh',
    city: 'Tehran',
    neighborhood: 'Elahiyeh & Fereshteh',
    titleFa: 'گشت طلایی الهیه، فرشته و سام سنتر',
    subtitleFa: 'کیمن، دستان ۲+، زیرزمین دستان و کانون دید',
    neighborhoodFa: 'الهیه و فرشته',
    themeColor: 'gray',
    isOpeningThisWeek: false,
    galleryIds: [1005, 1023, 28, 225], // Kyman, Dastan +2 (Sam Center), Dastan Basement, Dastan Did
    description:
      'Four premier galleries clustered within a 300-meter radius around Fereshteh street and Sam Center, featuring active exhibitions.',
    descriptionFa:
      'چهار نگارخانه شاخص در شعاع ۳۰۰ متری خیابان فرشته، بیدار و سام‌سنتر شامل گالری کیمن، دستان ۲+، زیرزمین دستان و کانون دید (فواصل زیر ۲۹۰ متر).',
    estimatedHours: 2.5,
    maxHopKm: 0.29
  },
  {
    id: 'active-motahari-circuit',
    title: 'Motahari & Mirzay-e Shirazi Circuit',
    subtitle: 'Painting & Sculpture Hub',
    city: 'Tehran',
    neighborhood: 'Beheshti & Motahari',
    titleFa: 'مدار هنری بهشتی و مطهری',
    subtitleFa: 'آریا، عصر، هور و بوستان',
    neighborhoodFa: 'بهشتی و مطهری',
    themeColor: 'orange',
    isOpeningThisWeek: false,
    galleryIds: [8, 467, 25, 938], // Arya, Asr, Hoor, Boostan
    description:
      'Four active galleries tightly knit along Mirzay-e Shirazi, Motahari, and Larestan with hops under 250 meters.',
    descriptionFa:
      'پیاده‌روی بسیار فشرده و دلنشین در خیابان‌های میرزای شیرازی، مطهری و لارستان شامل نگارخانه آریا، عصر، هور و بوستان (فواصل زیر ۲۵۰ متر).',
    estimatedHours: 2.5,
    maxHopKm: 0.25
  },
  {
    id: 'active-lolagar-trail',
    title: 'Lolagar & Neauphle-le-Château Heritage Trail',
    subtitle: 'Historic Architecture & Modern Art',
    city: 'Tehran',
    neighborhood: 'Downtown, Enghelab & Amirabad',
    titleFa: 'مسیر تاریخی لولاگر و نوفل‌لوشاتو',
    subtitleFa: 'آرت‌مارت، این/جا، سو و ایرانشهر',
    neighborhoodFa: 'مرکز، لولاگر و حافظ',
    themeColor: 'softblue',
    isOpeningThisWeek: false,
    galleryIds: [1020, 405, 487, 196], // Aartmaart (Lolagar), In/Ja, Soo Gallery, Iranshahr Gallery
    description:
      'Explore active contemporary art housed in renovated historical buildings in Lolagar alley, Neauphle-le-Château, and Villa (hops under 700 meters).',
    descriptionFa:
      'گشت پیاده در کوچه‌های تاریخی لولاگر، نوفل‌لوشاتو و خیابان ویلا شامل آرت‌مارت، گالری این/جا، گالری سو و گالری ایرانشهر (فواصل زیر ۷۰۰ متر).',
    estimatedHours: 2.5,
    maxHopKm: 0.70
  },
  {
    id: 'active-laleh-triangle',
    title: 'Museum & Laleh Park Cultural Triangle',
    subtitle: 'Green Oasis & Masterpieces',
    city: 'Tehran',
    neighborhood: 'Downtown, Enghelab & Amirabad',
    titleFa: 'مسیر پارک لاله و کشاورز',
    subtitleFa: 'موزه معاصر، لاله و گالری ۳۳',
    neighborhoodFa: 'کارگر شمالی و کشاورز',
    themeColor: 'darkblue',
    isOpeningThisWeek: false,
    galleryIds: [1014, 263, 43], // Gallery 33, Tehran Museum of Contemporary Art, Laleh Gallery
    description:
      'A triangle of 3 active galleries around Laleh Park and Keshavarz boulevard with hops under 825 meters.',
    descriptionFa:
      'مسیر فرهنگی و جذاب در پیرامون پارک لاله و بلوار کشاورز شامل گالری ۳۳، موزه هنرهای معاصر تهران و نگارخانه لاله (فواصل زیر ۸۲۵ متر).',
    estimatedHours: 2.5,
    maxHopKm: 0.82
  }
];

export const PERSIAN_CURATED_TOURS = PERSIAN_OPENING_TOURS;
export const CURATED_TOURS = PERSIAN_CURATED_TOURS;

function haversineDistKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * In walking mode, only keep consecutive stops where hop is <= maxHopKm (strictly <= 1.0 km).
 * Distant outliers (e.g. across expressways) are dropped, and tours with < 2 stops are excluded.
 */
function filterWalkableGalleryChain(
  galleryIds: number[],
  allGalleries: Gallery[],
  maxHopKm: number = 1.0
): number[] {
  const gList = galleryIds
    .map((id) => allGalleries.find((g) => g.id === id))
    .filter((g): g is Gallery => !!g);

  if (gList.length < 2) return [];

  const walkable: Gallery[] = [gList[0]];
  let current = gList[0];

  for (let i = 1; i < gList.length; i++) {
    const nextG = gList[i];
    const dist = haversineDistKm(current.lat, current.lng, nextG.lat, nextG.lng);
    if (dist <= maxHopKm) {
      walkable.push(nextG);
      current = nextG;
    }
  }

  return walkable.length >= 2 ? walkable.map((g) => g.id) : [];
}

function roadRouteToPersianTour(
  route: RoadRoute,
  isOpeningThisWeek: boolean,
  travelMode: 'driving' | 'walking',
  locale: Locale = 'fa'
): PersianCuratedTour {
  const themeColor: PersianCuratedTour['themeColor'] =
    route.color === '#E58B2E' || route.color === '#D97706' || route.color === '#BF1932'
      ? 'orange'
      : route.color === '#00A892' || route.color === '#6D01AD'
      ? 'softblue'
      : 'darkblue';

  const labelEn = getRoadRouteLabelEn(route.label);
  const modeBadge = isOpeningThisWeek ? 'افتتاحیه‌های این هفته' : 'نمایشگاه‌های فعال';
  const modeBadgeEn = isOpeningThisWeek ? 'This Week Openings' : 'Active Exhibitions';
  const suffix = travelMode === 'walking' ? ' (پیاده‌روی)' : '';
  const suffixEn = travelMode === 'walking' ? ' (Walk)' : '';

  return {
    id: `${isOpeningThisWeek ? 'dynamic-open' : 'dynamic-active'}-${route.id}`,
    title: labelEn,
    subtitle: `${modeBadgeEn} in ${labelEn}${suffixEn}`,
    city: 'Tehran',
    neighborhood: labelEn,
    description: `Curated route of galleries featuring ${modeBadgeEn.toLowerCase()} in ${labelEn}.`,
    estimatedHours: Math.max(1, Number((route.galleryIds.length * 0.5).toFixed(1))),
    galleryIds: route.galleryIds,
    titleFa: locale === 'en' ? labelEn : route.label,
    subtitleFa: `${modeBadge} در ${route.label}${suffix}`,
    descriptionFa: `مسیر چیدمان‌شده بین گالری‌های دارای ${modeBadge} در محدوده ${route.label}.`,
    neighborhoodFa: locale === 'en' ? labelEn : route.label,
    themeColor,
    isOpeningThisWeek,
    maxHopKm: route.maxHopKm || (travelMode === 'walking' ? 0.85 : 1.5)
  };
}

/**
 * Returns curated tours by exhibition filter mode ('openings-only' vs 'all-active')
 * and travel mode ('driving' vs 'walking'):
 *
 * - Dynamically computed from current weekly openings so weekly turnover never blanks out curated tours.
 * - In 'walking' mode: Ensures strict walking feasibility (consecutive hops <= 0.75-1.0 km).
 *
 * RULE: Hubs with fewer than MIN_TOUR_STOPS (3) galleries are hidden: a 2-stop "tour" is just a short walk.
 */
/** A ready tour needs at least this many galleries (Pedram, 8 Dey 1405). */
export const MIN_TOUR_STOPS = 3;

export function getCuratedToursByMode(
  allGalleries: Gallery[],
  mode: CuratedTourFilterMode = 'openings-only',
  travelMode: 'driving' | 'walking' = 'driving',
  locale: Locale = 'fa',
  on?: Date
): PersianCuratedTour[] {
  if (!allGalleries || allGalleries.length === 0) return [];

  // A gallery closed on the visit day is left out of the ready-made tours (it can still be added by hand).
  const visitDay = on ?? new Date();
  const day = mode === 'all-active' ? visitDay : openingNight(allGalleries.map((g) => g.activeExhibition?.openingDate), visitDay);
  allGalleries = allGalleries.filter((g) => !isClosedToday(g.id, day));

  if (mode === 'openings-only') {
    const dynamicOpeningRoutes = getCuratedRoadRoutes(allGalleries, travelMode, 'openings-only', locale, on);
    if (dynamicOpeningRoutes.length > 0) {
      return dynamicOpeningRoutes
        .map((r) => roadRouteToPersianTour(r, true, travelMode, locale))
        .filter((t) => t.galleryIds.length >= MIN_TOUR_STOPS);
    }
  }

  // Compute maximum Persian opening score for the current Friday cycle
  const maxOpeningScore = latestOpeningScore(allGalleries.map((g) => g.activeExhibition?.openingDate), day);

  const baseTours = mode === 'all-active' ? PERSIAN_ACTIVE_TOURS : PERSIAN_OPENING_TOURS;

  const filteredStatic = baseTours
    .map((tour) => {
      let validGalleryIds = tour.galleryIds.filter((id) => {
        const g = allGalleries.find((x) => x.id === id);
        if (!g || !g.activeExhibition || isExhibitionExpired(g.activeExhibition, getTodayPersianScore(day))) return false;
        if (mode === 'openings-only') {
          return isThisWeekOpening(g.activeExhibition?.openingDate, maxOpeningScore);
        }
        return !isNotYetOpen(g.activeExhibition, day);
      });

      if (travelMode === 'walking') {
        validGalleryIds = filterWalkableGalleryChain(validGalleryIds, allGalleries, 1.0);
      }

      return {
        ...tour,
        galleryIds: validGalleryIds
      };
    })
    .filter((tour) => tour.galleryIds.length >= MIN_TOUR_STOPS);

  const existingFaLabels = new Set(filteredStatic.map((t) => t.neighborhoodFa.trim()));
  const existingEnLabels = new Set(filteredStatic.map((t) => t.neighborhood.trim()));

  if (mode === 'all-active') {
    const dynamicActiveRoutes = getCuratedRoadRoutes(allGalleries, travelMode, 'all-active', 'fa', on);
    const representedHubs = new Set<string>([...existingFaLabels, ...existingEnLabels]);
    for (const r of dynamicActiveRoutes) {
      const enLabel = getRoadRouteLabelEn(r.label).trim();
      if (!representedHubs.has(r.label.trim()) && !representedHubs.has(enLabel) && r.galleryIds.length >= MIN_TOUR_STOPS) {
        filteredStatic.push(roadRouteToPersianTour(r, false, travelMode, locale));
        representedHubs.add(r.label.trim());
        representedHubs.add(enLabel);
      }
    }
  }

  return filteredStatic;
}

const SHORT_CHIP_EN_BY_ID: Record<string, string> = {
  'openings-karimkhan': 'Karimkhan & Sanai',
  'openings-beheshti': 'Beheshti & Motahari',
  'openings-elahiyeh': 'Elahiyeh & Fereshteh',
  'openings-vanak': 'Vanak & Zafar',
  'openings-museum-laleh': 'Laleh Park & Museum',
  'openings-niavaran': 'Niavaran & Farmanieh',
  'active-sanai-hub': 'Sanai & Kheradmand',
  'active-kheradmand-corridor': 'Kheradmand & Haft-e Tir',
  'active-vanak-corridor': 'Vanak & Khodami',
  'active-fereshteh-sam': 'Fereshteh & Sam Center',
  'active-motahari-circuit': 'Motahari & Shirazi',
  'active-lolagar-trail': 'Lolagar & Villa',
  'active-laleh-triangle': 'Laleh Park & Museum'
};

export function getShortCuratedTourTitle(tour: PersianCuratedTour, isEn: boolean): string {
  if (!isEn) {
    return tour.titleFa
      .replace('معاصر کریم‌خان', 'کریم‌خان')
      .replace('موزه معاصر و پارک لاله', 'پارک لاله و کشاورز')
      .replace('گذر افتتاحیه‌های ', '')
      .replace('مدار افتتاحیه‌های ', '')
      .replace('مسیر هنری ', '')
      .replace('گشت افتتاحیه‌های ', '')
      .replace('محور افتتاحیه‌های ', '')
      .replace('گذر هنر ', '')
      .replace('محور هنر ', '')
      .replace('محور ', '')
      .replace('گشت طلایی ', '')
      .replace('مدار هنری ', '')
      .replace('مسیر تاریخی ', '')
      .replace('مثلث ', '');
  }
  return SHORT_CHIP_EN_BY_ID[tour.id] || tour.title;
}
