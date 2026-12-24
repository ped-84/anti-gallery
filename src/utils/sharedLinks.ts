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
 */
export function isRouteForSelection(builtForIds: number[], selectedIds: number[]): boolean {
  if (builtForIds.length !== selectedIds.length) return false;
  const selected = new Set(selectedIds);
  return builtForIds.every((id) => selected.has(id));
}
