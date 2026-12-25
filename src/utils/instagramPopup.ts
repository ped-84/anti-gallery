/**
 * When the «follow us on Instagram» card may appear. The rules are Pedram's (4 Dey 1405):
 * as soon as they scroll past 30% of the page (no waiting time: a quick reader reached the
 * footer before the old 20 seconds and never saw it), never again once the visitor went to
 * our Instagram, and not for 30 days after they closed it.
 */
export const POPUP_STORAGE_KEY = 'artgasht_instagram_popup';
export const POPUP_SNOOZE_MS = 30 * 24 * 60 * 60 * 1000;
/** Below this viewport height (a phone on its side) the card would cover the page. */
export const POPUP_MIN_HEIGHT = 480;
export const POPUP_PAGE_SHARE = 0.3;
/** A real scroll, not the few pixels a finger moves while tapping. */
export const POPUP_MIN_SCROLL = 100;

/** `stored` is what rememberPopup wrote: 'followed', the time it was closed, or nothing. */
export function popupAllowed(stored: string | null, now: number): boolean {
  if (stored === 'followed') return false;
  const closedAt = Number(stored);
  return !stored || !Number.isFinite(closedAt) || now - closedAt >= POPUP_SNOOZE_MS;
}

/** The visitor has really scrolled and has seen 30% of the page. */
export function scrolledEnough(scrollY: number, viewport: number, pageHeight: number): boolean {
  return viewport >= POPUP_MIN_HEIGHT && scrollY >= POPUP_MIN_SCROLL && scrollY + viewport >= pageHeight * POPUP_PAGE_SHARE;
}

export function readPopupMemory(): string | null {
  try {
    return localStorage.getItem(POPUP_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function rememberPopup(value: 'followed' | number): void {
  try {
    // Having followed outlives a later close.
    if (localStorage.getItem(POPUP_STORAGE_KEY) !== 'followed') localStorage.setItem(POPUP_STORAGE_KEY, String(value));
  } catch {
    /* private mode: the card may come back next visit */
  }
}
