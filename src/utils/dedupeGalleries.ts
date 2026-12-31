import { Exhibition, Gallery } from '../types/gallery';
import { isNotYetOpen } from './persianUtils';

/**
 * Public-view clean-up for data merged from several sources (galleryinfo, Telegram, darz, manual).
 *
 * The scrapers can add the same physical gallery twice (e.g. darz creates «گالری امکان» with a new id
 * while galleryinfo already has it) and the same show twice (a darz/manual copy with a negative
 * eventId next to the real galleryinfo event, or the same show attached to a sibling hall at the
 * same address). This runs only on what visitors see; the admin panel keeps the raw records.
 */

const normFa = (s?: string | null): string =>
  (s || '')
    .replace(/[ي]/g, 'ی')
    .replace(/[ك]/g, 'ک')
    .replace(/[أإآ]/g, 'ا')
    .replace(/[ً-ٰٟ‌‍‎‏]/g, '')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[\s\-_.،,:؛;«»"'!?؟()]/g, '')
    .toLowerCase();

const galleryKey = (g: Gallery): string =>
  normFa(g.nameFa || g.name).replace(/^(گالری|نگارخانه|فضایهنری|فضای)/, '');

const titleKey = (e?: Exhibition | null): string => normFa(e?.title || e?.titleEn);

/** Title keys of shows that have not closed yet (expired shows do not make two galleries twins). */
const currentTitleKeys = (g: Gallery): string[] =>
  (g.exhibitions || [])
    .filter((e) => !e.isExpired)
    .map(titleKey)
    .filter((k) => k.length >= 3);

const distanceM = (a: Gallery, b: Gallery): number => {
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
};

/** Higher = better record to keep. Real galleryinfo ids are positive; richer records win ties. */
const exhibitionScore = (e: Exhibition): number =>
  ((e.eventId ?? 0) > 0 ? 100 : 0) +
  (e.titleEn ? 10 : 0) +
  (e.artistEn ? 5 : 0) +
  (e.poster ? 3 : 0) +
  (e.openingHours ? 1 : 0);

const galleryScore = (g: Gallery): number =>
  (g.image || g.logoImage ? 10 : 0) +
  (g.phone ? 3 : 0) +
  (g.website || g.instagram ? 2 : 0) +
  ((g.exhibitions || []).some((e) => (e.eventId ?? 0) > 0) ? 5 : 0);

function dedupeExhibitions(list: Exhibition[]): Exhibition[] {
  const best = new Map<string, Exhibition>();
  const order: string[] = [];
  for (const ex of list) {
    // An announced show never replaces the running one of the same title («بدون عنوان»).
    const key = `${titleKey(ex) || `id:${ex.eventId}`}${isNotYetOpen(ex) ? ':next' : ''}`;
    const prev = best.get(key);
    if (!prev) {
      best.set(key, ex);
      order.push(key);
    } else if (exhibitionScore(ex) > exhibitionScore(prev)) {
      best.set(key, ex);
    }
  }
  return order.map((k) => best.get(k)!);
}

function pickActive(g: Gallery, exhibitions: Exhibition[]): Exhibition | null | undefined {
  const active = g.activeExhibition;
  if (!active) return active;
  if (exhibitions.some((e) => e.eventId === active.eventId)) return active;
  const key = titleKey(active);
  // Never swap a running show for an announced one, or the other way round.
  const same = exhibitions.filter((e) => isNotYetOpen(e) === isNotYetOpen(active));
  return same.find((e) => titleKey(e) === key) || same[0] || exhibitions[0] || null;
}

export function dedupeGalleries(input: Gallery[]): Gallery[] {
  // 1. Merge duplicate records of the same gallery: same name within 300 m, or, under different
  //    names («گالری اِن» / «اِن گالری», «گالری وست» / «پلتفرم وَست»), within 250 m and listing the
  //    same current show. Input is sorted by id so the result never depends on the list order.
  const merged: Gallery[] = [];
  const isTwin = (m: Gallery, g: Gallery): boolean => {
    const d = distanceM(m, g);
    const key = galleryKey(g);
    if (key && galleryKey(m) === key && d < 300) return true;
    if (d >= 250) return false;
    const titles = new Set(currentTitleKeys(m));
    return currentTitleKeys(g).some((t) => titles.has(t));
  };
  for (const g of [...input].sort((a, b) => a.id - b.id)) {
    const twinIdx = merged.findIndex((m) => isTwin(m, g));
    if (twinIdx === -1) {
      merged.push(g);
      continue;
    }
    const twin = merged[twinIdx];
    const [keep, drop] = galleryScore(g) > galleryScore(twin) ? [g, twin] : [twin, g]; // tie: lower id stays
    merged[twinIdx] = {
      ...keep,
      exhibitions: [...(keep.exhibitions || []), ...(drop.exhibitions || [])],
      activeExhibition: keep.activeExhibition || drop.activeExhibition
    };
  }

  // 2. Same show listed twice inside one gallery.
  const cleaned = merged.map((g) => {
    if (!g.exhibitions || g.exhibitions.length < 2) return g;
    const exhibitions = dedupeExhibitions(g.exhibitions);
    return { ...g, exhibitions, activeExhibition: pickActive(g, exhibitions) };
  });

  // 3. A copied (negative-id) show that a sibling hall at the same address already lists.
  const coordKey = (g: Gallery) => `${g.lat.toFixed(4)},${g.lng.toFixed(4)}`;
  const realTitlesAt = new Map<string, Map<string, number>>();
  for (const g of cleaned) {
    const map = realTitlesAt.get(coordKey(g)) || new Map<string, number>();
    for (const e of g.exhibitions || []) if ((e.eventId ?? 0) > 0) map.set(titleKey(e), g.id);
    realTitlesAt.set(coordKey(g), map);
  }
  return cleaned.map((g) => {
    const real = realTitlesAt.get(coordKey(g));
    if (!real || !g.exhibitions) return g;
    const exhibitions = g.exhibitions.filter((e) => {
      if ((e.eventId ?? 0) > 0) return true;
      const owner = real.get(titleKey(e));
      return owner === undefined || owner === g.id;
    });
    if (exhibitions.length === g.exhibitions.length) return g;
    return { ...g, exhibitions, activeExhibition: pickActive(g, exhibitions) };
  });
}
