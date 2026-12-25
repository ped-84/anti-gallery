import { Exhibition, Gallery } from '../types/gallery';
import { EXHIBITION_CORRECTIONS, GALLERY_CORRECTIONS } from '../data/corrections';
import { stripSourceLinks } from '../data/sourceLinks';
import { NEIGHBORHOOD_FA_MAP } from './persianUtils';

/**
 * Public-view fixes applied before `dedupeGalleries`:
 * 1. hand-checked corrections from `src/data/corrections.ts`;
 * 2. an "artist" that is really the show type («نمایشگاه انفرادی نقاشی/») is cleared;
 * 3. the area label always comes from the seven fixed Tehran areas, so cards, filter and tours agree.
 */

// galleryinfo puts the show type in the artist field when it has no artist name.
const TYPE_AS_ARTIST = /^نمایشگاه\s*(انفرادی|گروهی)?\s*(نقاشی|عکس|مجسمه|حجم|طراحی|چیدمان|ویدئو|سفال|خوشنویسی|تصویرسازی)?[\s/\\،,.-]*$/;

export function isTypeNotArtist(artist?: string | null): boolean {
  const a = (artist || '').trim();
  return a !== '' && TYPE_AS_ARTIST.test(a);
}

function correctExhibition<T extends Exhibition | null | undefined>(ex: T): T {
  if (!ex) return ex;
  const fix = ex.eventId !== undefined ? EXHIBITION_CORRECTIONS[ex.eventId] : undefined;
  let out: Exhibition = ex;
  if (fix) {
    const { venue: _venue, ...fields } = fix;
    out = { ...ex, ...fields };
  }
  if (isTypeNotArtist(out.artist)) {
    out = { ...out, artist: '', type: out.type || (out.artist || '').replace(/[\s/\\]+$/, '') };
  }
  return out as T;
}

export function applyDataCorrections(galleries: Gallery[]): Gallery[] {
  return galleries.map((g) => {
    const fix = GALLERY_CORRECTIONS[g.id];
    let out: Gallery = fix ? { ...g, ...fix, ...(fix.addressFa ? { address: fix.addressFa } : {}) } : g;
    const canonicalArea = out.neighborhood ? NEIGHBORHOOD_FA_MAP[out.neighborhood] : undefined;
    if (canonicalArea && out.neighborhoodFa !== canonicalArea && out.city === 'Tehran') {
      out = { ...out, neighborhoodFa: canonicalArea };
    }
    const exhibitions = out.exhibitions?.map(correctExhibition);
    const activeExhibition = correctExhibition(out.activeExhibition);
    if (exhibitions !== out.exhibitions || activeExhibition !== out.activeExhibition) {
      out = { ...out, exhibitions, activeExhibition };
    }
    // A show held elsewhere moves the address and the map point, only while it is the current show.
    const current = out.activeExhibition;
    const venue = current?.eventId !== undefined ? EXHIBITION_CORRECTIONS[current.eventId]?.venue : undefined;
    if (venue && !current?.isExpired) {
      out = { ...out, ...venue, address: venue.addressFa };
    }
    return stripSourceLinks(out);
  });
}

// Cities whose galleries sometimes arrive labelled «Tehran» by the scrapers.
const OTHER_CITY = /انزلی|رشت|گیلان|اصفهان|شیراز|کاشان|مشهد|بجنورد|کیش|تبریز|کرج|قزوین|یزد|کرمان|اهواز|ساری|گرگان|همدان/;

/** The UI shows Tehran only (other cities stay in the data). Shared by the app and the data audit. */
export function isShownInTehran(g: Gallery): boolean {
  const city = (g.city || '').toLowerCase();
  if (city !== 'tehran' && g.cityFa !== 'تهران') return false;
  const addr = g.addressFa || g.address || '';
  const m = addr.match(OTHER_CITY);
  // «بهار شیراز» and «کرج» as a street name are in Tehran; an address that names Tehran is Tehran.
  if (m && !addr.includes('تهران') && !addr.includes('بهار شیراز')) return false;
  return true;
}
