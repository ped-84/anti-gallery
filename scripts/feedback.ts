/**
 * «گزارش مشکل»: POST /api/report from the 10-second report dialog.
 * Stored in data/reports.jsonl on the volume and forwarded to the ambassador-bot admins.
 * No names or raw IPs are stored; a salted IP hash is kept only in memory for rate limiting.
 * A Telegram ID is stored only when the person types one (optional field, for the bug-hunt prize).
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type express from 'express';
import { notifyAdmins } from './ambassadors.ts';

const KINDS: Record<string, string> = {
  gallery_info: 'اطلاعات گالری یا نمایشگاه',
  hours: 'ساعت کار یا تاریخ',
  route: 'مسیر یا ترتیب گشت',
  broken: 'خرابی یا کندی',
  idea: 'پیشنهاد',
  other: 'دیگر'
};
const MAX_PER_HOUR = 8;
const salt = crypto.randomBytes(16).toString('hex');
const recent = new Map<string, number[]>();

const clean = (v: unknown, max: number) =>
  String(v ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .trim()
    .slice(0, max);

/** Optional Telegram ID typed by the reporter: keep only a valid @username, else nothing. */
function telegramId(v: unknown): string {
  const s = clean(v, 40).replace(/^https?:\/\/t\.me\//i, '').replace(/^@/, '');
  return /^[A-Za-z][A-Za-z0-9_]{3,31}$/.test(s) ? '@' + s : '';
}

export function setupFeedback(app: express.Express, opts: { dataDir: string; isPrimary: boolean }) {
  const file = path.join(opts.dataDir, 'reports.jsonl');

  app.post('/api/report', (req, res) => {
    if (!opts.isPrimary) return res.status(503).json({ error: 'mirror' });
    const kind = clean(req.body?.kind, 20);
    if (!KINDS[kind]) return res.status(400).json({ error: 'kind' });

    const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '';
    const key = crypto.createHash('sha256').update(salt + ip).digest('hex').slice(0, 16);
    const now = Date.now();
    const times = (recent.get(key) || []).filter((t) => now - t < 3600_000);
    if (times.length >= MAX_PER_HOUR) return res.status(429).json({ error: 'rate' });
    times.push(now);
    recent.set(key, times);

    const entry = {
      at: new Date(now).toISOString(),
      kind,
      text: clean(req.body?.text, 1500),
      page: clean(req.body?.page, 80),
      version: clean(req.body?.version, 30),
      lang: clean(req.body?.lang, 4),
      viewport: clean(req.body?.viewport, 20),
      context: clean(req.body?.context, 120),
      contact: telegramId(req.body?.contact),
      ua: clean(req.headers['user-agent'], 160)
    };
    try {
      fs.appendFileSync(file, JSON.stringify(entry) + '\n', 'utf-8');
    } catch (e) {
      console.error('[Feedback] write failed:', (e as Error).message);
      return res.status(500).json({ error: 'write' });
    }
    void notifyAdmins(
      `گزارش مشکل تازه\nنوع: ${KINDS[kind]}\n${entry.text ? 'متن: ' + entry.text + '\n' : ''}${entry.contact ? 'گزارش‌دهنده: ' + entry.contact + '\n' : ''}صفحه: ${entry.page} · ${entry.lang} · ${entry.viewport}\n${entry.context} · ${entry.version}`
    );
    res.json({ ok: true });
  });
}

/** Last N reports, newest first (for the bot's /reports command and tests). */
export function readRecentReports(dataDir: string, n = 10): any[] {
  try {
    const lines = fs.readFileSync(path.join(dataDir, 'reports.jsonl'), 'utf-8').trim().split('\n');
    return lines.slice(-n).reverse().map((l) => JSON.parse(l));
  } catch {
    return [];
  }
}
