/**
 * A saved tour lives for 6 days after its last change (Pedram, 3 Dey 1405): a visitor who comes
 * back a week later starts with an empty tour instead of one they no longer remember choosing.
 */
export const TOUR_TTL_MS = 6 * 24 * 60 * 60 * 1000;

const SAVED_AT = 'artgasht_tour_saved_at';
const IDS = 'gallerygardi_selected_ids';
const TOUR_KEYS = [IDS, 'gallerygardi_ordered_ids', 'gallerygardi_start_id', 'gallerygardi_end_id', 'artgasht_route_anyway', 'gallerygardi_my_tour', 'gallerygardi_tour_source', SAVED_AT];

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Call before the saved tour is read. A tour saved before this rule starts its 6 days now. */
export function expireSavedTour(store: Store, now = Date.now()): void {
  const savedAt = Number(store.getItem(SAVED_AT));
  if (!savedAt) {
    store.setItem(SAVED_AT, String(now));
    return;
  }
  if (now - savedAt > TOUR_TTL_MS) TOUR_KEYS.forEach((key) => store.removeItem(key));
}

/** Saves the selection; only a real change restarts the 6 days, so merely visiting does not. */
export function saveTour(store: Store, ids: number[], now = Date.now()): void {
  const next = JSON.stringify(ids);
  if (store.getItem(IDS) === next && store.getItem(SAVED_AT)) return;
  store.setItem(IDS, next);
  store.setItem(SAVED_AT, String(now));
}
