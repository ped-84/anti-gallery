/**
 * Server-side SEO helpers: sitemap.xml, security.txt, and JSON-LD for the shows on now.
 * Kept in scripts/ because the runtime image copies scripts/ and src/data/ but not src/utils/.
 */

import { EXHIBITION_CORRECTIONS, GALLERY_CORRECTIONS } from '../src/data/corrections.ts';

export const SITE_ORIGIN = 'https://artgasht.com';

/** Pages that exist. Anything else answers 404 (it used to answer 200: a "soft 404"). */
export const KNOWN_PAGES = ['/', '/en', '/privacy', '/en/privacy'];

export function isKnownPage(p: string): boolean {
  const clean = p.replace(/\/+$/, '') || '/';
  return KNOWN_PAGES.includes(clean) || clean === '/index.html';
}

export function buildSitemap(lastModIso: string): string {
  const day = lastModIso.slice(0, 10);
  const alt = (fa: string, en: string) =>
    `    <xhtml:link rel="alternate" hreflang="fa" href="${SITE_ORIGIN}${fa}"/>\n` +
    `    <xhtml:link rel="alternate" hreflang="en" href="${SITE_ORIGIN}${en}"/>\n`;
  const url = (loc: string, fa: string, en: string, freq: string, prio: string) =>
    `  <url>\n    <loc>${SITE_ORIGIN}${loc}</loc>\n${alt(fa, en)}    <lastmod>${day}</lastmod>\n    <changefreq>${freq}</changefreq>\n    <priority>${prio}</priority>\n  </url>`;
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    url('/', '/', '/en', 'daily', '1.0'),
    url('/en', '/', '/en', 'daily', '0.8'),
    url('/privacy', '/privacy', '/en/privacy', 'yearly', '0.2'),
    url('/en/privacy', '/privacy', '/en/privacy', 'yearly', '0.1'),
    '</urlset>',
    ''
  ].join('\n');
}

export function buildSecurityTxt(now = new Date()): string {
  const expires = new Date(now.getTime() + 300 * 24 * 3600 * 1000).toISOString();
  return [
    `Contact: ${SITE_ORIGIN}/?report=1`,
    `Expires: ${expires}`,
    'Preferred-Languages: fa, en',
    `Canonical: ${SITE_ORIGIN}/.well-known/security.txt`,
    ''
  ].join('\n');
}

// ---- Dates: «13 آذر 1405» → 2026-12-04 -------------------------------------------------------

const MONTHS: Record<string, number> = {
  فروردین: 1, اردیبهشت: 2, خرداد: 3, تیر: 4, مرداد: 5, شهریور: 6,
  مهر: 7, آبان: 8, آذر: 9, دی: 10, بهمن: 11, اسفند: 12
};

function jalaliToGregorian(jy: number, jm: number, jd: number): [number, number, number] {
  let gy = jy <= 979 ? 621 : 1600;
  const y = jy <= 979 ? jy : jy - 979;
  let days = 365 * y + Math.floor(y / 33) * 8 + Math.floor(((y % 33) + 3) / 4) + 78 + jd + (jm < 7 ? (jm - 1) * 31 : (jm - 7) * 30 + 186);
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
  const leap = (gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0;
  const md = [0, 31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let gm = 1;
  for (; gm <= 12 && gd > md[gm]; gm++) gd -= md[gm];
  return [gy, gm, gd];
}

const latin = (s: string) => s.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));

export function persianDateToIso(s?: string): string | null {
  const m = latin(s || '').match(/(\d{1,2})\s+(فروردین|اردیبهشت|خرداد|تیر|مرداد|شهریور|مهر|آبان|آذر|دی|بهمن|اسفند)\s+(\d{4})/);
  if (!m) return null;
  const [gy, gm, gd] = jalaliToGregorian(Number(m[3]), MONTHS[m[2]], Number(m[1]));
  return `${gy}-${String(gm).padStart(2, '0')}-${String(gd).padStart(2, '0')}`;
}

function rangeIso(range?: string): [string | null, string | null] {
  const parts = (range || '').split(/\s+تا\s+/);
  return [persianDateToIso(parts[0]), persianDateToIso(parts[1])];
}

// ---- JSON-LD ---------------------------------------------------------------------------------

const clean = (s?: string) => String(s || '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim();

/** Strip phones, hours and links that the sources append to addresses. */
function shortAddress(a?: string): string {
  const s = clean(a);
  const cut = s.search(/(\+98|0\d{2,3})[\s-]?\d{3,4}[\s-]?\d{3,4}|\d{8,}|روزهای تعطیل|ساعات کار|https?:|www\.|@/);
  return (cut > 10 ? s.slice(0, cut) : s).replace(/[\s،,.-]+$/, '');
}

/**
 * ItemList of ExhibitionEvent for the Tehran shows on now. `galleries` is the public list
 * (deleted records already removed). At most 40 events, newest openings first.
 */
export function buildEventsJsonLd(galleries: any[], today = new Date(), en = false): string {
  const todayIso = today.toISOString().slice(0, 10);
  const events: { start: string; data: any }[] = [];
  const seen = new Set<string>();
  for (const raw of galleries) {
    const g = { ...raw, ...(GALLERY_CORRECTIONS[raw.id] || {}) };
    if (g.city !== 'Tehran' || g.deleted) continue;
    for (const rawEx of g.exhibitions || []) {
      const ex = { ...rawEx, ...(EXHIBITION_CORRECTIONS[rawEx.eventId] || {}) };
      if (ex.isExpired) continue;
      const [start, end] = rangeIso(ex.fullDateRange);
      if (!start || !end || end < todayIso || start > todayIso) continue;
      const key = `${clean(ex.title)}|${end}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const name = clean(en && ex.titleEn ? ex.titleEn : ex.title);
      const artist = clean(en && ex.artistEn ? ex.artistEn : ex.artist);
      const poster = ex.poster && String(ex.poster).startsWith('/') ? `${SITE_ORIGIN}${ex.poster}` : undefined;
      events.push({
        start,
        data: {
          '@type': 'ExhibitionEvent',
          name,
          startDate: start,
          endDate: end,
          eventStatus: 'https://schema.org/EventScheduled',
          eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
          isAccessibleForFree: true,
          ...(poster ? { image: poster } : {}),
          ...(artist && !/^نمایشگاه/.test(artist) ? { performer: { '@type': 'Person', name: artist.slice(0, 200) } } : {}),
          location: {
            '@type': 'ArtGallery',
            name: clean(en ? g.name : g.nameFa || g.name),
            address: { '@type': 'PostalAddress', streetAddress: shortAddress(ex.venue?.addressFa || g.addressFa || g.address), addressLocality: 'Tehran', addressCountry: 'IR' },
            geo: { '@type': 'GeoCoordinates', latitude: ex.venue?.lat ?? g.lat, longitude: ex.venue?.lng ?? g.lng }
          },
          ...(ex.url && String(ex.url).startsWith('https://') && !/galleryinfo/i.test(String(ex.url)) ? { url: ex.url } : {})
        }
      });
    }
  }
  events.sort((a, b) => b.start.localeCompare(a.start));
  const page = en ? `${SITE_ORIGIN}/en` : `${SITE_ORIGIN}/`;
  const graph = [
    {
      '@type': 'WebSite',
      '@id': `${SITE_ORIGIN}/#website`,
      url: page,
      name: en ? 'Art Gasht' : 'آرت‌گشت',
      inLanguage: en ? 'en' : 'fa',
      description: en
        ? "This week's art exhibitions in Tehran on one map, with a route planner for gallery visits."
        : 'نمایشگاه‌های هنری این هفتهٔ تهران روی یک نقشه، با مسیریاب بازدید از گالری‌ها.'
    },
    {
      '@type': 'ItemList',
      name: en ? 'Art exhibitions on now in Tehran' : 'نمایشگاه‌های در حال برگزاری تهران',
      numberOfItems: Math.min(events.length, 40),
      itemListElement: events.slice(0, 40).map((e, i) => ({ '@type': 'ListItem', position: i + 1, item: e.data }))
    }
  ];
  // </script> cannot appear: clean() removes < and >, and JSON.stringify escapes nothing else that matters here.
  return `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c")}</script>`;
}
