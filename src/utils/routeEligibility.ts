import type { Gallery } from '../types/gallery';
import { isClosedToday } from './galleryHours';
import { getTodayPersianScore, isExhibitionExpired, parsePersianDateToScore } from './persianUtils';

/** Why a selected gallery is left out of the route. */
export type SetAsideReason = 'closed-today' | 'not-yet-open' | 'show-ended' | 'no-show';

/** The show a gallery card presents: the active one, or else the first listed one. */
const shownShow = (g: Gallery) => g.activeExhibition || g.exhibitions?.[0] || null;

const hasOpened = (s: { openingDate?: string }, day: number) => !s.openingDate || parsePersianDateToScore(s.openingDate) <= day;

/** null when the gallery is open on the visit day (as far as we know) and has a show running then. */
export function setAsideReason(gallery: Gallery, now: Date = new Date()): SetAsideReason | null {
  if (isClosedToday(gallery.id, now)) return 'closed-today';
  return showReason(gallery, now);
}

/** true when the next show of this venue opens after that day and nothing runs until then. */
export function waitsForOpening(gallery: Gallery, now: Date = new Date()): boolean {
  return showReason(gallery, now) === 'not-yet-open';
}

function showReason(gallery: Gallery, now: Date): SetAsideReason | null {
  const day = getTodayPersianScore(now);
  const venue = [gallery, ...(gallery.siblingSpaces || [])];
  const shows = venue.map(shownShow).filter((s) => s !== null);
  const live = shows.filter((s) => !isExhibitionExpired(s, day));
  if (live.some((s) => hasOpened(s, day))) return null;
  if (!live.length) return shows.length ? 'show-ended' : 'no-show';
  // The next show is already announced: the previous one may still be on until then.
  const running = venue.flatMap((g) => g.exhibitions || []).some((s) => s.closingDate && hasOpened(s, day) && !isExhibitionExpired(s, day));
  return running ? null : 'not-yet-open';
}

/** `forced` holds the ids the visitor put back with «با این حال در مسیر بگذار». */
export function splitForRoute(galleries: Gallery[], forced: ReadonlySet<number>, now: Date = new Date()) {
  const route: Gallery[] = [];
  const aside: { gallery: Gallery; reason: SetAsideReason }[] = [];
  for (const gallery of galleries) {
    const reason = forced.has(gallery.id) ? null : setAsideReason(gallery, now);
    if (reason) aside.push({ gallery, reason });
    else route.push(gallery);
  }
  return { route, aside };
}
