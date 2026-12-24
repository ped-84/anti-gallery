/**
 * Read-only relay to galleryinfo.ir, served by the Iran mirror (artgasht.ir) for the primary in
 * Frankfurt, which cannot reach that site. Same allow-list as scripts/iran-relay/index.php.
 * Only the primary's own address may call it, so it is not an open proxy and needs no shared secret.
 */
import { promises as dns } from 'node:dns';
import type { Express, Request, Response } from 'express';

const ORIGIN = 'https://galleryinfo.ir';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';

export function isAllowedRequest(method: string, path: string): boolean {
  if (path.includes('..') || /[\s\\]/.test(path)) return false;
  if (path === '/API/GetMoreEvents') return method === 'POST';
  if (method !== 'GET') return false;
  return /^\/(Gallery|Event)\/(fa|en)\/\d+$/.test(path) || /^\/Images\/(Events|Galleries)\/[A-Za-z0-9_.-]+\.(jpe?g|png|webp|gif)$/i.test(path);
}

export function isPrimaryAddress(ip: string, primaryIps: string[]): boolean {
  return primaryIps.includes(ip.replace(/^::ffff:/, ''));
}

/**
 * The event list answers only a visitor who opened the events page first (otherwise the body is
 * the single word "user"), so the relay does what a browser does: open the page, keep its cookies.
 * No account and no sign-in is involved.
 */
export async function visitorCookie(get: typeof fetch = fetch): Promise<string> {
  const page = await get(`${ORIGIN}/Events/fa`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(25000) });
  await page.arrayBuffer();
  return page.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
}

/** What a browser on the events page would send. galleryinfo refuses the list without Origin. */
export function relayHeaders(method: string, cookie: string): Record<string, string> {
  return {
    'User-Agent': UA,
    Referer: `${ORIGIN}/Events/fa`,
    ...(cookie ? { Cookie: cookie, 'X-Requested-With': 'XMLHttpRequest' } : {}),
    ...(method === 'POST' ? { Origin: ORIGIN, 'Content-Type': 'application/json; charset=utf-8' } : {})
  };
}

export function setupGalleryInfoRelay(app: Express, opts: { enabled: boolean; primaryHost: string }): void {
  if (!opts.enabled) return;
  const handle = async (req: Request, res: Response) => {
    const ip = String(req.headers['x-real-ip'] || req.socket.remoteAddress || '');
    const primaryIps = await dns.resolve4(opts.primaryHost).catch(() => [] as string[]);
    if (!isPrimaryAddress(ip, primaryIps)) return res.status(403).json({ error: 'Forbidden', ip });
    const path = String(req.query.path || '');
    if (!isAllowedRequest(req.method, path)) return res.status(403).json({ error: 'Path not allowed' });
    try {
      const cookie = req.method === 'POST' ? await visitorCookie() : '';
      const cookieNames = cookie.split('; ').map((c) => c.split('=')[0]).filter(Boolean).join(',') || 'none';
      const upstream = await fetch(ORIGIN + path, {
        method: req.method,
        redirect: 'manual',
        headers: relayHeaders(req.method, cookie),
        body: req.method === 'POST' ? JSON.stringify(req.body || {}).slice(0, 4096) : undefined,
        signal: AbortSignal.timeout(20000)
      });
      const type = upstream.headers.get('content-type') || 'application/octet-stream';
      res.status(upstream.status).set({ 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      // the relay is for a program, never for a browser to render another site's page as ours
      if (type.includes('html')) res.set('Content-Security-Policy', 'sandbox');
      const body = Buffer.from(await upstream.arrayBuffer());
      // galleryinfo answers the single word "user" when it does not accept the visitor; say what we sent
      if (req.method === 'POST' && body.toString() === 'user') return res.status(502).json({ error: 'no list for this visitor', cookies: cookieNames });
      res.send(body);
    } catch (err) {
      res.status(502).json({ error: `galleryinfo.ir: ${(err as Error).message}` });
    }
  };
  app.get('/api/gi-relay', handle);
  app.post('/api/gi-relay', handle);
}
