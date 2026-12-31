/**
 * Google Analytics 4 (property «Art Gasht», stream artgasht.com).
 *
 * Loaded lazily after the page is idle, so the app never waits for Google.
 * If googletagmanager.com is unreachable (e.g. Iran's national intranet),
 * the script simply fails to load and every track() call is a silent no-op.
 * No ad features: Google signals and ad personalisation are disabled.
 */

export const GA_MEASUREMENT_ID = 'G-14GTQH54JM';

type GtagFn = (...args: unknown[]) => void;

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: GtagFn;
  }
}

let initialised = false;

function isExcludedPage(): boolean {
  const { pathname, hash, search, hostname } = window.location;
  if (hostname === 'localhost' || hostname === '127.0.0.1') return true;
  return (
    pathname === '/admin' ||
    pathname.endsWith('/admin') ||
    pathname.endsWith('/admin/') ||
    hash === '#admin' ||
    hash === '#/admin' ||
    search.includes('admin=1')
  );
}

export function initAnalytics(): void {
  if (initialised || typeof window === 'undefined') return;
  if (isExcludedPage()) return;
  initialised = true;

  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() {
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer!.push(arguments);
  };
  window.gtag('js', new Date());
  window.gtag('config', GA_MEASUREMENT_ID, {
    allow_google_signals: false,
    allow_ad_personalization_signals: false
  });

  const load = () => {
    const s = document.createElement('script');
    s.async = true;
    s.src = `https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`;
    s.onerror = () => {
      /* unreachable network: keep the app untouched */
    };
    document.head.appendChild(s);
  };

  const idle = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void })
    .requestIdleCallback;
  if (idle) {
    idle(load, { timeout: 4000 });
  } else {
    setTimeout(load, 2000);
  }
}

/** Send a GA4 event. Safe to call anywhere; does nothing if analytics is off. */
export function track(event: string, params: Record<string, unknown> = {}): void {
  try {
    if (typeof window !== 'undefined' && typeof window.gtag === 'function') {
      window.gtag('event', event, params);
    }
  } catch {
    /* never let analytics break the app */
  }
}

/** A visitor leaving for a navigation app: the closest thing to «they are going». */
export function trackExit(app: 'google_maps' | 'neshan' | 'waze', scope: 'tour' | 'stop' | 'gallery', params: Record<string, unknown> = {}): void {
  track('route_exit', { app, scope, ...params });
}
