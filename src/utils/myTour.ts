/**
 * The tour the visitor built by hand, kept beside the current selection. A ready tour or a shared
 * link only borrows the selection (Pedram, 11 Dey 1405: his own tour was gone after trying one),
 * so «گشت من» can bring it back. It expires together with the saved tour (tourExpiry.ts).
 */
export interface MyTour {
  ids: number[];
  start: number | null;
  end: number | null;
  anyway: number[];
  /** Stops as shown on the map, so a manual order comes back. */
  order: number[];
  mode: 'driving' | 'walking' | null;
  round: boolean;
}

/** mine: «گشت من» follows the selection. ready: borrowed. fresh: a borrowed one was emptied. */
export type TourSource = 'mine' | 'ready' | 'fresh';

const TOUR = 'gallerygardi_my_tour';
const SOURCE = 'gallerygardi_tour_source';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const numbers = (value: unknown): number[] => (Array.isArray(value) ? value.filter((x): x is number => typeof x === 'number') : []);

export function readMyTour(store: Store): MyTour {
  let saved: Partial<MyTour> | null = null;
  try { saved = JSON.parse(store.getItem(TOUR) || 'null'); } catch {}
  return {
    ids: numbers(saved?.ids),
    start: saved?.start ?? null,
    end: saved?.end ?? null,
    anyway: numbers(saved?.anyway),
    order: numbers(saved?.order),
    mode: saved?.mode === 'driving' || saved?.mode === 'walking' ? saved.mode : null,
    round: saved?.round === true
  };
}

export function writeMyTour(store: Store, tour: MyTour): void {
  try { store.setItem(TOUR, JSON.stringify(tour)); } catch {}
}

export function readTourSource(store: Store): TourSource {
  try {
    const saved = store.getItem(SOURCE);
    return saved === 'ready' || saved === 'fresh' ? saved : 'mine';
  } catch {
    return 'mine';
  }
}

export function writeTourSource(store: Store, source: TourSource): void {
  try { store.setItem(SOURCE, source); } catch {}
}

/**
 * After the visitor adds or removes by hand. Editing a borrowed tour never replaces «گشت من»
 * (one stray tap would lose it); emptying it and building two stops or more does.
 */
export function sourceAfterEdit(source: TourSource, mineCount: number, countAfter: number): TourSource {
  if (mineCount === 0) return 'mine';
  if (source !== 'mine' && countAfter === 0) return 'fresh';
  if (source === 'fresh' && countAfter >= 2) return 'mine';
  return source;
}

export const sameStops = (a: number[], b: number[]): boolean => a.length === b.length && a.every((id) => b.includes(id));
