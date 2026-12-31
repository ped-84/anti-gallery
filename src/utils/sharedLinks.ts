import type { Gallery } from '../types/gallery';

/** `?gallery=<id>`: a direct link to one gallery (used in messages to galleries and artists). */
export function readGalleryParam(search: string): number | null {
  const raw = new URLSearchParams(search).get('gallery');
  return raw && /^\d{1,9}$/.test(raw) ? Number(raw) : null;
}

/** The gallery with this id, or the venue that holds it as a sibling space. */
export function findLinkedGallery(galleries: Gallery[], id: number): Gallery | null {
  return (
    galleries.find((g) => g.id === id) ||
    galleries.find((g) => g.siblingSpaces?.some((s) => s.id === id)) ||
    null
  );
}

/**
 * Routes are built asynchronously. A result may be shown only if it was built for the stops that
 * are selected now; otherwise a late answer for the previous tour overwrites a shared link.
 * `knownIds` are the galleries the builder had: a selected gallery that only arrived with the
 * server list later must not make the finished route look stale.
 */
export function isRouteForSelection(builtForIds: number[], selectedIds: number[], knownIds?: Set<number>): boolean {
  const relevant = knownIds ? selectedIds.filter((id) => knownIds.has(id)) : selectedIds;
  if (builtForIds.length !== relevant.length) return false;
  const selected = new Set(relevant);
  return builtForIds.every((id) => selected.has(id));
}

/**
 * A route keeps the gallery objects it was built from. When the list is replaced (the server list
 * arriving after first paint) its stops must show the new data. Returns the same route object when
 * nothing changed, so setting it again does not re-render.
 */
export function withFreshStops<T extends { orderedGalleries: Gallery[] }>(route: T, galleries: Gallery[]): T {
  const byId = new Map(galleries.map((g) => [g.id, g]));
  const stops = route.orderedGalleries.map((g) => byId.get(g.id) || g);
  return stops.every((g, i) => g === route.orderedGalleries[i]) ? route : { ...route, orderedGalleries: stops };
}
