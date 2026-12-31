/**
 * Topic filter of the gallery list (Pedram, 3 Dey 1405): «نقاشی / طراحی / مجسمه و حجم / عکاسی /
 * چاپ دستی / سایر». «سایر» holds everything else, including shows whose topic is «نامشخص».
 *
 * A topic matches only shows that are on now (in «این هفته»: only this week's openings), so a
 * finished show never answers «می‌خواهم عکاسی ببینم».
 */
import { Exhibition, Gallery } from '../types/gallery';
import { getExhibitionMedium, isExhibitionExpired, isThisWeekOpening, isNotYetOpen, MEDIUM_UNKNOWN, closingLimitScore, getTodayPersianScore, parsePersianEndDateToScore } from './persianUtils';

export type Topic = 'painting' | 'drawing' | 'sculpture' | 'photo' | 'print' | 'other';
export type TopicChoice = Topic | 'all';
export type ListTab = 'this-week' | 'all-active' | 'all';

/** Chip order; «سایر» is always last. */
export const TOPICS: { id: Topic; fa: string; en: string }[] = [
  { id: 'painting', fa: 'نقاشی', en: 'Painting' },
  { id: 'drawing', fa: 'طراحی', en: 'Drawing' },
  { id: 'sculpture', fa: 'مجسمه و حجم', en: 'Sculpture' },
  { id: 'photo', fa: 'عکاسی', en: 'Photography' },
  { id: 'print', fa: 'چاپ دستی', en: 'Printmaking' },
  { id: 'other', fa: 'سایر', en: 'Other' }
];

const PATTERNS: [Topic, RegExp][] = [
  ['painting', /نقاشی|آبرنگ|رنگ ?روغن|نگارگری|مینیاتور/],
  ['drawing', /طراحی(?! ?(گرافیک|داخلی|لباس|صنعتی))/],
  ['sculpture', /مجسمه|تندیس|سرامیک|سفال|(^|\s)حجم/],
  ['photo', /عکاسی|عکس/],
  ['print', /چاپ دستی/]
];

/** A medium label can belong to two topics («نقاشی و طراحی»); it always belongs to at least one. */
export function topicsOfMedium(medium: string): Topic[] {
  const text = (medium || '')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\u200c/g, ' ')
    // «نقاشی‌خط» is calligraphy, not painting
    .replace(/نقاشی ?خط/g, ' ');
  const found = PATTERNS.filter(([, re]) => re.test(text)).map(([topic]) => topic);
  return found.length ? found : ['other'];
}

const mediumCache = new WeakMap<Exhibition, string>();

function mediumOfShow(show: Exhibition): string {
  let medium = mediumCache.get(show);
  if (medium === undefined) {
    medium = getExhibitionMedium(show.title, show.artist, show.type, show.eventId, show.medium);
    mediumCache.set(show, medium);
  }
  return medium;
}

/** The shows a visitor can still see at this gallery, the card's own show first. */
export function currentShows(gallery: Gallery, tab: ListTab, maxOpeningScore?: number): Exhibition[] {
  const seen = new Set<string | number>();
  return [gallery.activeExhibition, ...(gallery.exhibitions || [])].filter((show): show is Exhibition => {
    if (!show) return false;
    const key = show.eventId ?? show.title;
    if (seen.has(key)) return false;
    seen.add(key);
    if (isExhibitionExpired(show)) return false;
    // Only the opening batch may hold an announced show: the other tabs list what is on now.
    return tab === 'this-week' ? isThisWeekOpening(show.openingDate, maxOpeningScore) : !isNotYetOpen(show);
  });
}

/** The show of this gallery that ends soonest within its last five days, or null. */
export function closingShow(gallery: Gallery, now: Date = new Date()): Exhibition | null {
  const today = getTodayPersianScore(now);
  const limit = closingLimitScore(now);
  const end = (s: Exhibition) => parsePersianEndDateToScore(s.fullDateRange, s.closingDate);
  const closing = [gallery.activeExhibition, ...(gallery.exhibitions || [])].filter(
    (s): s is Exhibition => !!s && !isExhibitionExpired(s, today) && !isNotYetOpen(s, now) && end(s) <= limit
  );
  return closing.sort((a, b) => end(a) - end(b))[0] || null;
}

/** The show that puts this gallery under the topic, or null when it has none. */
export function showForTopic(gallery: Gallery, topic: Topic, tab: ListTab, maxOpeningScore?: number): Exhibition | null {
  return currentShows(gallery, tab, maxOpeningScore).find((s) => topicsOfMedium(mediumOfShow(s)).includes(topic)) || null;
}

export function hasUnknownTopic(gallery: Gallery, tab: ListTab, maxOpeningScore?: number): boolean {
  return currentShows(gallery, tab, maxOpeningScore).some((s) => mediumOfShow(s) === MEDIUM_UNKNOWN);
}

export function countTopics(galleries: Gallery[], tab: ListTab, maxOpeningScore?: number): Record<Topic, number> {
  const counts: Record<Topic, number> = { painting: 0, drawing: 0, sculpture: 0, photo: 0, print: 0, other: 0 };
  for (const gallery of galleries) {
    const topics = new Set(currentShows(gallery, tab, maxOpeningScore).flatMap((s) => topicsOfMedium(mediumOfShow(s))));
    topics.forEach((t) => counts[t]++);
  }
  return counts;
}

/**
 * The gallery as its card should show it under a topic: the matching show in place of the main one.
 * The main poster of the gallery belongs to the main show, so it must not leak onto another show.
 */
export function withShow(gallery: Gallery, show: Exhibition): Gallery {
  const main = gallery.activeExhibition;
  if (main && (show === main || show.eventId === main.eventId)) return gallery;
  return { ...gallery, activeExhibition: show, posterImage: show.poster || undefined, posterSmall: show.posterSmall || undefined };
}
