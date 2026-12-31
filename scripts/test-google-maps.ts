import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitGoogleMapsRoute, buildGoogleMapsUrl, GOOGLE_STOPS_PER_LINK } from '../src/utils/routeOptimizer';

const stops = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i + 1, lat: 35 + (i + 1) / 100, lng: 51 }) as any);
const at = (url: string, name: string) => new URL(url).searchParams.get(name);
const visited = (url: string) => [...(at(url, 'waypoints')?.split('|') ?? []), at(url, 'destination')!];
const point = (g: { lat: number; lng: number }) => `${g.lat},${g.lng}`;

test('a route that fits one link is unchanged', () => {
  const list = stops(4);
  const parts = splitGoogleMapsRoute(list, undefined, 'driving', false, GOOGLE_STOPS_PER_LINK.phone);
  assert.equal(parts.length, 1);
  assert.equal(parts[0].url, buildGoogleMapsUrl(list, undefined, 'driving', false));
});

test('every stop is in exactly one part, in order, with at most 3 waypoints each', () => {
  for (let n = 1; n <= 23; n++) {
    for (const origin of [undefined, { lat: 35.9, lng: 51.9 }]) {
      for (const round of [false, true]) {
        const list = stops(n);
        const parts = splitGoogleMapsRoute(list, origin, 'walking', round, GOOGLE_STOPS_PER_LINK.phone);
        const seen = parts.flatMap((p) => visited(p.url));
        const back = round && (origin || n > 1) ? [point(origin ?? list[0])] : [];
        assert.deepEqual(seen, [...list.map(point), ...back], `n=${n} round=${round} origin=${!!origin}`);
        parts.forEach((p, i) => {
          assert.ok((at(p.url, 'waypoints')?.split('|').length ?? 0) <= 3 || (parts.length === 1 && round), `waypoints n=${n}`);
          assert.equal(at(p.url, 'travelmode'), 'walking');
          if (i > 0) assert.equal(at(p.url, 'origin'), null, 'a later part starts where the visitor is');
        });
      }
    }
  }
});

test('part labels cover the stops', () => {
  const parts = splitGoogleMapsRoute(stops(9), undefined, 'driving', false, 4);
  assert.deepEqual(parts.map((p) => [p.first, p.last]), [[1, 4], [5, 8], [9, 9]]);
});
