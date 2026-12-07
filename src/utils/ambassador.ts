/**
 * Ambassador links (?ref=<code>). Counting lives on our own server (scripts/ambassadors.ts).
 *
 * - On load: keep the first ref this browser saw (7 days) and a random visitor id.
 * - The first time the visitor picks a curated tour or builds a route, report it once.
 * Nothing here can break the app: storage or network errors are ignored.
 */

const REF_KEY = 'ag_amb_ref';
const VID_KEY = 'ag_vid';
const DONE_KEY = 'ag_amb_done';
const WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

interface StoredRef {
  code: string;
  at: number;
}

function safeGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
function safeSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* private mode or storage full */
  }
}

function visitorId(): string {
  let vid = safeGet(VID_KEY);
  if (!vid || !/^[a-zA-Z0-9-]{16,64}$/.test(vid)) {
    vid =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
    safeSet(VID_KEY, vid);
  }
  return vid;
}

function storedRef(): StoredRef | null {
  try {
    const raw = safeGet(REF_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredRef;
    if (!parsed?.code || Date.now() - parsed.at > WINDOW_MS) return null;
    return parsed;
  } catch {
    return null;
  }
}

function post(path: string, body: Record<string, string>): Promise<Response | null> {
  try {
    return fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      keepalive: true
    }).catch(() => null);
  } catch {
    return Promise.resolve(null);
  }
}

/** Call once on page load. */
export function captureAmbassadorRef(): void {
  if (typeof window === 'undefined') return;
  let code: string | null = null;
  try {
    code = new URLSearchParams(window.location.search).get('ref');
  } catch {
    return;
  }
  if (!code) return;
  code = code.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12);
  if (code.length < 4) return;
  // First touch wins: a later link does not take over a ref still inside its window.
  if (!storedRef()) safeSet(REF_KEY, JSON.stringify({ code, at: Date.now() }));
  void post('/api/amb/visit', { ref: code, vid: visitorId() });
}

/** Call when the visitor picks a curated tour or builds a route (a "route user"). */
export function noteRouteUser(): void {
  if (typeof window === 'undefined') return;
  if (safeGet(DONE_KEY)) return;
  const ref = storedRef();
  if (!ref) return;
  safeSet(DONE_KEY, '1');
  void post('/api/amb/convert', { ref: ref.code, vid: visitorId() }).then((res) => {
    // Network failure: allow one more try on the next route.
    if (!res) {
      try {
        window.localStorage.removeItem(DONE_KEY);
      } catch {
        /* ignore */
      }
    }
  });
}
