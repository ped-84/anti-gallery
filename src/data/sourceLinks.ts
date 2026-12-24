// The source site is never linked or named to visitors (Pedram, 3 Dey 1405).
const SOURCE_SITE = /galleryinfo/i;

export function stripSourceLinks<T extends object>(g: T): T {
  const out: any = { ...g };
  for (const key of ['website', 'instagram', 'sourceUrl'] as const) {
    if (SOURCE_SITE.test(out[key] || '')) delete out[key];
  }
  if (out.exhibitions) {
    out.exhibitions = out.exhibitions.map((ex: any) => {
      if (!SOURCE_SITE.test(ex?.url || '')) return ex;
      const { url: _url, ...rest } = ex;
      return rest;
    });
  }
  if (SOURCE_SITE.test(out.activeExhibition?.url || '')) {
    const { url: _url, ...rest } = out.activeExhibition;
    out.activeExhibition = rest;
  }
  return out as T;
}
