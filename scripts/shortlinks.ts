/**
 * Short share links (bug-hunt suggestion, 10 Dey 1405): POST /api/short turns the long
 * "?g=1,2,3&mode=walk&utm_..." query of a shared route into artgasht.com/s/<code>.
 *
 * Safety: only a query string is stored (never a full URL) and /s/<code> always redirects to
 * this same site, so it cannot be used as an open redirect. No external shortener (the site must
 * work on Iran's intranet). The code is derived from the query, so the same route gets the same
 * code. Stored in data/short-links.json on the volume; capped; rate-limited per salted IP hash.
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type express from 'express';

const MAX_QUERY = 400;
const MAX_LINKS = 20000;
const MAX_PER_HOUR = 60;
const QUERY_OK = /^[A-Za-z0-9=&,._%+\-]+$/;
const salt = crypto.randomBytes(16).toString('hex');
const recent = new Map<string, number[]>();

type Link = { q: string; en?: 1; t: number };

export function setupShortLinks(app: express.Express, opts: { dataDir: string }) {
  const file = path.join(opts.dataDir, 'short-links.json');
  let links: Record<string, Link> = {};
  try {
    links = JSON.parse(fs.readFileSync(file, 'utf-8')) || {};
  } catch {
    links = {};
  }
  const save = () => {
    try {
      const tmp = file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(links));
      fs.renameSync(tmp, file);
    } catch (e) {
      console.error('[shortlinks] save failed', (e as Error).message);
    }
  };

  app.post('/api/short', (req, res) => {
    const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '';
    const key = crypto.createHash('sha256').update(salt + ip).digest('hex').slice(0, 16);
    const now = Date.now();
    const times = (recent.get(key) || []).filter((t) => now - t < 3600_000);
    if (times.length >= MAX_PER_HOUR) return res.status(429).json({ error: 'rate' });
    times.push(now);
    recent.set(key, times);

    let q = String(req.body?.q ?? '').replace(/^\?/, '');
    const en = req.body?.en ? 1 : 0;
    if (!q || q.length > MAX_QUERY || !QUERY_OK.test(q)) return res.status(400).json({ error: 'bad' });
    // Only deep-link params a shared route needs.
    const keep = /^(g|any|day|hour|mode|tour|ref|utm_source|utm_medium|utm_campaign|utm_content)$/;
    const parts = q.split('&').filter((p) => keep.test(p.split('=')[0]));
    if (!parts.some((p) => p.startsWith('g=') || p.startsWith('tour='))) return res.status(400).json({ error: 'bad' });
    q = parts.join('&');

    const code = crypto.createHash('sha256').update(`${en}|${q}`).digest('base64url').slice(0, 7);
    if (!links[code]) {
      if (Object.keys(links).length >= MAX_LINKS) return res.status(507).json({ error: 'full' });
      links[code] = en ? { q, en: 1, t: now } : { q, t: now };
      save();
    }
    res.json({ code });
  });

  app.get('/s/:code', (req, res) => {
    const l = links[String(req.params.code)];
    res.setHeader('X-Robots-Tag', 'noindex');
    res.setHeader('Cache-Control', 'public, max-age=300');
    if (!l) return res.redirect(302, '/');
    res.redirect(302, `/${l.en ? 'en' : ''}?${l.q}`);
  });
}
