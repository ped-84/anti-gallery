import express from 'express';
import { stripSourceLinks } from './src/data/sourceLinks';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import https from 'https';
import crypto from 'crypto';
import { fork } from 'child_process';
import { setupAmbassadors, ambassadorStatus } from './scripts/ambassadors.ts';
import { setupFeedback } from './scripts/feedback.ts';
import { setupGalleryInfoRelay } from './scripts/gi-relay';
import { setupShortLinks } from './scripts/shortlinks.ts';
import { buildSitemap, buildSecurityTxt, buildEventsJsonLd, isKnownPage } from './scripts/seo.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

// Do not tell the world which framework answers (security report, 17 Azar 1405).
app.disable('x-powered-by');

// One host per site: www.artgasht.com → artgasht.com (and www.artgasht.ir → artgasht.ir).
app.use((req, res, next) => {
  const host = String(req.headers.host || '');
  if (/^www\./i.test(host)) {
    res.redirect(301, `https://${host.replace(/^www\./i, '')}${req.originalUrl}`);
    return;
  }
  next();
});

// Content Security Policy, first in report-only mode: the browser reports what would be blocked
// (console) without blocking it. Switch the header name to Content-Security-Policy once the live
// site shows no reports. Inline scripts in index.html and the map/analytics hosts are allowed.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://static.neshan.org https://www.googletagmanager.com",
  "style-src 'self' 'unsafe-inline' https://static.neshan.org",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https:",
  "worker-src 'self' blob:",
  "child-src 'self' blob:",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
  'upgrade-insecure-requests'
].join('; ');
app.use((req, res, next) => {
  if (!req.path.startsWith('/api/')) res.setHeader('Content-Security-Policy-Report-Only', CSP);
  next();
});

// High body size limit for base64 image uploads in admin
app.use(express.json({ limit: '20mb' }));

// Persistent Data & Uploads directories (mounted via Docker volume)
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const IMAGE_CACHE_DIR = path.join(DATA_DIR, 'image_cache');
const GALLERIES_FILE = path.join(DATA_DIR, 'galleries.json');
const EXHIBITIONS_FILE = path.join(DATA_DIR, 'exhibitions_fa.json');
const STANDALONE_FILE = path.join(DATA_DIR, 'STANDALONE');
const LAST_SYNC_FILE = path.join(DATA_DIR, 'last-sync.txt');

// Source seed baseline files
const SEED_GALLERIES_FILE = path.join(__dirname, 'src', 'data', 'galleries.json');
const SEED_EXHIBITIONS_FILE = path.join(__dirname, 'src', 'data', 'exhibitions_fa.json');

// Ensure persistent folders exist
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}
if (!fs.existsSync(IMAGE_CACHE_DIR)) {
  fs.mkdirSync(IMAGE_CACHE_DIR, { recursive: true });
}

// --------------------------------------------------------
// Safe JSON persistence
// --------------------------------------------------------
// Write to a temp file in the same folder, then rename over the target.
// rename() is atomic on the same filesystem, so a crash mid-write can never
// leave a half-written (corrupt) galleries.json behind.
function writeJsonAtomic(filePath: string, data: unknown) {
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmpPath, filePath);
}

function readJsonArray(filePath: string): any[] | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

const BACKUP_DIR = path.join(DATA_DIR, 'backups', 'startup');
const MAX_STARTUP_BACKUPS = 10;

// Keep a copy of the live file before startup touches it (last 10 kept).
function backupBeforeChange(filePath: string, name: string) {
  try {
    if (!fs.existsSync(filePath)) return;
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    fs.copyFileSync(filePath, path.join(BACKUP_DIR, `${name}.${stamp}.json`));
    const old = fs
      .readdirSync(BACKUP_DIR)
      .filter((f) => f.startsWith(`${name}.`))
      .sort()
      .reverse()
      .slice(MAX_STARTUP_BACKUPS);
    old.forEach((f) => fs.rmSync(path.join(BACKUP_DIR, f), { force: true }));
  } catch (e) {
    console.warn(`[Data] Could not back up ${name}:`, e);
  }
}

function timestampOf(record: any): number {
  const t = record && record.updatedAt ? new Date(record.updatedAt).getTime() : NaN;
  return Number.isNaN(t) ? 0 : t;
}

// Merge the seed bundled in the Docker image into the live data on the volume.
// The live data is the source of truth (admin edits + server scraper). Rules:
//   - seed record whose id is not on the volume  -> added
//   - same id, seed has a strictly newer updatedAt -> seed version wins
//   - otherwise the volume version is kept (admin edits, soft deletes survive deploys)
//   - nothing is ever removed from the volume
function mergeSeedIntoLive(live: any[], seed: any[]): { merged: any[]; added: number; updated: number } {
  const byId = new Map<any, number>();
  live.forEach((g, i) => {
    if (g && g.id !== undefined) byId.set(g.id, i);
  });
  const merged = live.slice();
  let added = 0;
  let updated = 0;
  for (const s of seed) {
    if (!s || s.id === undefined) continue;
    const idx = byId.get(s.id);
    if (idx === undefined) {
      merged.push(s);
      byId.set(s.id, merged.length - 1);
      added++;
    } else if (timestampOf(s) > timestampOf(merged[idx])) {
      // Never resurrect a record that was deleted on the live server.
      merged[idx] = merged[idx].deleted ? { ...s, deleted: true, deletedAt: merged[idx].deletedAt } : s;
      updated++;
    }
  }
  return { merged, added, updated };
}

function syncGalleriesFromSeed() {
  const seed = readJsonArray(SEED_GALLERIES_FILE);
  if (!seed) return;
  const live = readJsonArray(GALLERIES_FILE);
  if (!live || live.length === 0) {
    if (fs.existsSync(GALLERIES_FILE)) backupBeforeChange(GALLERIES_FILE, 'galleries-unreadable');
    writeJsonAtomic(GALLERIES_FILE, seed);
    console.log(`[Data] Seeded galleries.json (${seed.length} records)`);
    return;
  }
  const { merged, added, updated } = mergeSeedIntoLive(live, seed);
  if (added === 0 && updated === 0) {
    console.log('[Data] galleries.json is up to date with the seed; nothing changed');
    return;
  }
  backupBeforeChange(GALLERIES_FILE, 'galleries');
  writeJsonAtomic(GALLERIES_FILE, merged);
  console.log(`[Data] Merged seed into galleries.json: ${added} added, ${updated} newer from seed`);
}

// Exhibitions file is written only by the scraper; keep the live copy unless it is missing or broken.
function syncExhibitionsFromSeed() {
  const seed = readJsonArray(SEED_EXHIBITIONS_FILE);
  if (!seed) return;
  const live = readJsonArray(EXHIBITIONS_FILE);
  if (live && live.length > 0) return;
  if (fs.existsSync(EXHIBITIONS_FILE)) backupBeforeChange(EXHIBITIONS_FILE, 'exhibitions-unreadable');
  writeJsonAtomic(EXHIBITIONS_FILE, seed);
  console.log(`[Data] Seeded exhibitions_fa.json (${seed.length} records)`);
}

syncGalleriesFromSeed();
syncExhibitionsFromSeed();

// ========================================================
// 1. Role & Standalone Mode Configuration
// ========================================================
// PRIMARY = Germany VPS (artgasht.com) - Source of truth with admin panel enabled
// MIRROR  = Iran VPS (artgasht.ir)    - Normally read-only replica synced from primary
const SERVER_ROLE = (process.env.SERVER_ROLE || 'primary').toLowerCase(); // 'primary' | 'mirror'

// galleryinfo.ir does not open from Frankfurt: the primary reads it through the Iran mirror.
// The sync script inherits this variable; if the mirror is down it falls back to Telegram + Darz.
if (SERVER_ROLE === 'primary' && process.env.NODE_ENV === 'production' && !process.env.GALLERYINFO_RELAY_URL) {
  process.env.GALLERYINFO_RELAY_URL = 'https://artgasht.ir/api/gi-relay';
}

function isStandaloneMode(): boolean {
  return fs.existsSync(STANDALONE_FILE);
}

function isAdminAllowed(): boolean {
  if (!ADMIN_CREDENTIALS_OK) return false;
  // If explicitly disabled via env
  if (process.env.ADMIN_ENABLED === 'false') {
    return isStandaloneMode();
  }
  // On primary: admin is enabled by default unless ADMIN_ENABLED=false
  if (SERVER_ROLE === 'primary') {
    return process.env.ADMIN_ENABLED !== 'false';
  }
  // On mirror: admin is strictly DISABLED unless the local STANDALONE flag file exists!
  return isStandaloneMode();
}

const APP_VERSION = 'بتا V 1.253';

function getLastSyncTime(): string | null {
  try {
    if (fs.existsSync(LAST_SYNC_FILE)) {
      return fs.readFileSync(LAST_SYNC_FILE, 'utf-8').trim();
    }
  } catch {}
  return null;
}

function getBuildVersionInfo(): { sha?: string; builtAt?: string } | null {
  for (const candidate of [
    path.join(__dirname, 'dist', 'version.json'),
    path.join(__dirname, 'public', 'version.json')
  ]) {
    try {
      if (fs.existsSync(candidate)) {
        const parsed = JSON.parse(fs.readFileSync(candidate, 'utf-8'));
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {}
  }
  return null;
}

// Data Helper Functions (with automatic updatedAt timestamp preservation)
function getGalleries(): any[] {
  try {
    if (fs.existsSync(GALLERIES_FILE)) {
      return JSON.parse(fs.readFileSync(GALLERIES_FILE, 'utf-8'));
    }
    if (fs.existsSync(SEED_GALLERIES_FILE)) {
      return JSON.parse(fs.readFileSync(SEED_GALLERIES_FILE, 'utf-8'));
    }
  } catch (err: any) {
    console.error('[Data] Error reading galleries:', err.message);
  }
  return [];
}

function saveGalleries(galleries: any[]) {
  writeJsonAtomic(GALLERIES_FILE, galleries);
}

// Soft-deleted records stay in the file (so deletes replicate to the mirror and
// survive seed merges) but are never sent to visitors.
function getVisibleGalleries(): any[] {
  return getGalleries().filter((g) => !g.deleted);
}

// ========================================================
// 2. Admin Authentication & Rate Limiting
// ========================================================
// No fallback values: this repository is public, so any default would be a public password.
// If either variable is missing or too short, the admin panel stays disabled.
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const ADMIN_SECRET = process.env.ADMIN_SECRET || '';
// Username and the panel's address are secrets too (Pedram, 17 Azar 1405): /admin is the first
// guess, so the login page lives only at /<ADMIN_PATH>, and the login asks for a username as well.
const ADMIN_USERNAME = process.env.ADMIN_USERNAME || '';
const ADMIN_PATH = (process.env.ADMIN_PATH || '').replace(/^\/+|\/+$/g, '');
const ADMIN_PATH_OK = /^[a-z0-9][a-z0-9-]{5,63}$/i.test(ADMIN_PATH) && !/admin/i.test(ADMIN_PATH);
const KNOWN_PUBLIC_VALUES = new Set([
  'artgasht2026',
  'artgasht-secret-token-key-2026',
  'changeThisToALongRandomAlphanumericPassword2026',
  'generateA32CharAlphanumericSecretStringHere2026',
  'K8mP2x9Lq4vW7zR1tY5nB3cD6eF0jH9a',
  'X7vB2mK9qL4zR1tY5nP8wD3cE6fJ0hA1'
]);
const ADMIN_CREDENTIALS_OK =
  ADMIN_PATH_OK &&
  ADMIN_USERNAME.length >= 4 &&
  ADMIN_PASSWORD.length >= 12 &&
  ADMIN_SECRET.length >= 16 &&
  !KNOWN_PUBLIC_VALUES.has(ADMIN_PASSWORD) &&
  !KNOWN_PUBLIC_VALUES.has(ADMIN_SECRET);
if (!ADMIN_CREDENTIALS_OK) {
  console.warn(
    '[Security] ADMIN_PATH (6-64 chars, letters/digits/-, not containing "admin"), ADMIN_USERNAME (4+), ADMIN_PASSWORD (12+) and ADMIN_SECRET (16+) must be set in .env to non-public values. Admin panel is DISABLED until then.'
  );
}
const ADMIN_TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // admin sessions expire after 12 hours

// Rate Limiter for Login: max 5 failed attempts per IP within 15 minutes
interface LoginAttemptRecord {
  failedCount: number;
  lockedUntil: number;
}
const loginRateLimitMap = new Map<string, LoginAttemptRecord>();

function checkRateLimit(ip: string): { allowed: boolean; remainingSeconds?: number } {
  const now = Date.now();
  const record = loginRateLimitMap.get(ip);
  if (!record) return { allowed: true };

  if (record.lockedUntil > now) {
    const remainingSeconds = Math.ceil((record.lockedUntil - now) / 1000);
    return { allowed: false, remainingSeconds };
  }

  if (record.lockedUntil <= now && record.failedCount >= 5) {
    loginRateLimitMap.delete(ip);
    return { allowed: true };
  }

  return { allowed: true };
}

function recordFailedLogin(ip: string) {
  const now = Date.now();
  const record = loginRateLimitMap.get(ip) || { failedCount: 0, lockedUntil: 0 };
  record.failedCount += 1;
  if (record.failedCount >= 5) {
    record.lockedUntil = now + 15 * 60 * 1000; // 15 minute lock
    console.warn(`[Security] IP ${ip} locked out for 15 minutes due to 5 failed login attempts`);
  }
  loginRateLimitMap.set(ip, record);
}

function recordSuccessfulLogin(ip: string) {
  loginRateLimitMap.delete(ip);
}

function safeEqual(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function signAdminPayload(expiresAt: number): string {
  // Including the password means changing ADMIN_PASSWORD logs out every session.
  return crypto.createHmac('sha256', ADMIN_SECRET).update(`admin:${expiresAt}:${ADMIN_PASSWORD}`).digest('hex');
}

// Token format: "<expiresAtMs>.<hmac>"
function generateAdminToken(): string {
  const expiresAt = Date.now() + ADMIN_TOKEN_TTL_MS;
  return `${expiresAt}.${signAdminPayload(expiresAt)}`;
}

function isValidAdminToken(token: string): boolean {
  const [expStr, sig] = token.split('.');
  const expiresAt = Number(expStr);
  if (!sig || !Number.isFinite(expiresAt) || expiresAt < Date.now()) return false;
  return safeEqual(sig, signAdminPayload(expiresAt));
}

function verifyAdminAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
  if (!isAdminAllowed()) {
    return res.status(403).json({
      error: 'پنل مدیریت در سرور آینه (Mirror) غیرفعال است. ویرایش تنها در سرور اصلی (Primary) یا با فعال‌سازی حالت STANDALONE مجاز است.'
    });
  }

  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : (req.headers['x-admin-token'] as string);
  if (!token || !isValidAdminToken(token)) {
    return res.status(401).json({ error: 'نشست مدیریت منقضی شده یا نامعتبر است. لطفاً دوباره وارد شوید.' });
  }
  next();
}

// Dynamic Neshan Web Key resolution (per domain env: artgasht.ir vs artgasht.com)
function getNeshanKey(host: string = ''): string {
  const cleanHost = host.toLowerCase();
  if (cleanHost.includes('artgasht.ir') && process.env.NESHAN_KEY_IR) {
    return process.env.NESHAN_KEY_IR;
  }
  if (cleanHost.includes('artgasht.com') && process.env.NESHAN_KEY_COM) {
    return process.env.NESHAN_KEY_COM;
  }
  return process.env.NESHAN_WEB_KEY || 'web.cd0b84e26a35496f87485087bce939da';
}

// ========================================================
// 3. Optional Upstream Scraper (Switchable via SCRAPER_ENABLED)
// ========================================================
// Default: Scraper is enabled by default on Primary, disabled only if SCRAPER_ENABLED=false
const SCRAPER_ENABLED = process.env.SCRAPER_ENABLED !== 'false' && SERVER_ROLE !== 'mirror';

function getInitialActiveExhibitionsCount(): number {
  const exList = readJsonArray(EXHIBITIONS_FILE);
  if (exList && exList.length > 0) {
    return exList.filter((x: any) => !x?.isExpired).length;
  }
  const galleries = readJsonArray(GALLERIES_FILE);
  if (galleries) {
    return galleries.filter((g: any) => g?.activeExhibition && !g.activeExhibition.isExpired).length;
  }
  return 0;
}

function getInitialSyncReport(): { source?: string; at?: string } {
  try {
    return JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'sync-report.json'), 'utf-8')) || {};
  } catch {
    return {};
  }
}

const initialReport = getInitialSyncReport();

let syncState = {
  lastSyncTime: initialReport.at || new Date().toISOString(),
  lastSyncStatus: SCRAPER_ENABLED ? 'موفق (داده‌های فعال بارگذاری شدند)' : 'غیرفعال (طبق پیکربندی سرور)',
  isSyncing: false,
  lastSource: (initialReport.source || '') as string, // 'galleryinfo' | 'telegram' | 'darz' | 'telegram+darz' | 'bridge'
  activeExhibitionsCount: getInitialActiveExhibitionsCount(),
  scheduleDescription: SCRAPER_ENABLED
    ? 'شنبه تا چهارشنبه روزی یک بار ساعت ۱ بامداد · پنجشنبه هر ۳ ساعت · از ۲۲ پنجشنبه تا پایان جمعه هر ۳۰ دقیقه'
    : 'کران‌جاب اسکرپر در این سرور غیرفعال است'
};

// Sync schedule (Tehran time, Pedram's decision 19 Azar 1405):
// - Thursday 22:00 until Friday midnight: every 30 minutes (openings are posted then).
// - Thursday before 22:00: every 3 hours.
// - Saturday to Wednesday: once a day at 01:00 (almost nothing changes).
function getTehranClock(now: Date): { weekday: string; hour: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Tehran',
    weekday: 'short',
    hour: 'numeric',
    hour12: false
  }).formatToParts(now);
  const weekday = parts.find((p) => p.type === 'weekday')?.value || '';
  const hour = parseInt(parts.find((p) => p.type === 'hour')?.value || '12', 10) % 24;
  return { weekday, hour };
}

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

function isSyncDue(now: Date, lastSyncAt: number): boolean {
  const elapsed = now.getTime() - lastSyncAt;
  const { weekday, hour } = getTehranClock(now);
  if (weekday === 'Fri' || (weekday === 'Thu' && hour >= 22)) return elapsed >= 30 * MINUTE_MS;
  if (weekday === 'Thu') return elapsed >= 3 * HOUR_MS;
  // Saturday to Wednesday: one run in the 01:00 hour; a safety run if a whole day was missed.
  if (hour === 1 && elapsed >= 2 * HOUR_MS) return true;
  return elapsed >= 26 * HOUR_MS;
}

const SYNC_REPORT_FILE = path.join(DATA_DIR, 'sync-report.json');
const SOURCE_LABELS: Record<string, string> = {
  galleryinfo: 'گالری‌اینفو',
  'galleryinfo-relay': 'گالری‌اینفو (مستقیم از رله ایران)',
  telegram: 'کانال تلگرام گالری‌اینفو (سایت گالری‌اینفو از خارج ایران در دسترس نیست)',
  darz: 'درز آرت (دارای نمایشگاه‌های جاری و افتتاحیه‌های هفته)',
  'telegram+darz': 'تلگرام گالری‌اینفو + درز آرت (جایگزین خودکار)',
  bridge: 'ارسال از گوشی (پل گالری‌اینفو)'
};

function readSyncReport(): { ok?: boolean; source?: string; error?: string; postersCached?: number; medium?: unknown } {
  try {
    return JSON.parse(fs.readFileSync(SYNC_REPORT_FILE, 'utf-8')) || {};
  } catch {
    return {};
  }
}

// Fill posters galleryinfo.ir will not give us (blocked outside Iran) from darz.art / Telegram.
// Runs in a child process: at start, after each sync, and every 6 hours. See scripts/fill-posters-darz.cjs.
let fillPostersRunning = false;
function fillMissingPosters() {
  if (fillPostersRunning) return;
  fillPostersRunning = true;
  try {
    const child = fork(path.join(__dirname, 'scripts', 'run-fill-posters.cjs'), [], { env: { ...process.env, DATA_DIR }, stdio: 'inherit' });
    child.on('exit', () => (fillPostersRunning = false));
    child.on('error', () => (fillPostersRunning = false));
  } catch {
    fillPostersRunning = false;
  }
}
setInterval(fillMissingPosters, 6 * 3600 * 1000);

async function syncExhibitions(options: { eventsFile?: string } = {}): Promise<{ success: boolean; count: number; error?: string; source?: string }> {
  if (!SCRAPER_ENABLED) {
    return { success: false, count: syncState.activeExhibitionsCount, error: 'اسکرپر روی این سرور غیرفعال است' };
  }
  if (syncState.isSyncing) {
    return { success: false, count: syncState.activeExhibitionsCount, error: 'همگام‌سازی در حال انجام است' };
  }

  syncState.isSyncing = true;
  console.log(`[Auto-Sync] Running full GalleryInfo sync at ${new Date().toISOString()}...`);

  try {
    const syncScriptPath = path.join(__dirname, 'scripts', 'sync-galleryinfo.cjs');
    if (!fs.existsSync(syncScriptPath)) {
      throw new Error(`Sync script not found at ${syncScriptPath}`);
    }

    const syncResult = await new Promise<{ code: number | null }>((resolve) => {
      const child = fork(syncScriptPath, options.eventsFile ? ['--events-file', options.eventsFile] : [], {
        env: {
          ...process.env,
          DATA_DIR
        },
        stdio: 'inherit'
      });
      child.on('exit', (code) => resolve({ code }));
      child.on('error', (err) => {
        console.error('[Auto-Sync] Fork error:', err.message);
        resolve({ code: 1 });
      });
    });

    if (syncResult.code === 0) {
      const freshGalleries = getGalleries();
      let activeCount = 0;
      if (fs.existsSync(EXHIBITIONS_FILE)) {
        try {
          const exList = JSON.parse(fs.readFileSync(EXHIBITIONS_FILE, 'utf-8'));
          if (Array.isArray(exList)) activeCount = exList.filter((x: any) => !x?.isExpired).length;
        } catch {}
      }
      const report = readSyncReport();
      const sourceLabel = report.source ? SOURCE_LABELS[report.source] || report.source : '';
      syncState.lastSource = report.source || '';
      syncState.lastSyncTime = new Date().toISOString();
      syncState.lastSyncStatus = `موفق (${freshGalleries.length} نگارخانه و ${activeCount} نمایشگاه به‌روز شدند${sourceLabel ? ` · منبع: ${sourceLabel}` : ''})`;
      syncState.activeExhibitionsCount = activeCount || freshGalleries.length;
      syncState.isSyncing = false;
      console.log(`[Auto-Sync] Completed successfully! Fresh count: ${freshGalleries.length} galleries.`);
      setTimeout(fillMissingPosters, 3000);
      return { success: true, count: syncState.activeExhibitionsCount, source: report.source };
    } else {
      const report = readSyncReport();
      throw new Error(report.error || `Sync script exited with code ${syncResult.code}`);
    }
  } catch (err: any) {
    console.warn('[Auto-Sync] Sync warning (using existing verified database):', err.message);
    syncState.isSyncing = false;
    syncState.lastSyncStatus = `استفاده از پایگاه معتبر (${err.message})`;
    return { success: false, count: syncState.activeExhibitionsCount, error: err.message };
  }
}

// Background Cron Scheduler (only active if SCRAPER_ENABLED=true)
if (SCRAPER_ENABLED) {
  let lastSyncTimestamp = Date.now();

  // Run initial sync shortly after startup
  setTimeout(() => {
    console.log('[Scheduler] Running initial post-startup sync...');
    syncExhibitions().catch((err) => console.error('[Scheduler] Initial sync error:', err));
  }, 5000);

  setInterval(async () => {
    if (isSyncDue(new Date(), lastSyncTimestamp)) {
      console.log(`[Scheduler] Interval elapsed. Running sync...`);
      lastSyncTimestamp = Date.now();
      await syncExhibitions();
    }
  }, 60 * 1000);
}

// ========================================================
// 4. Endpoints & API Routes
// ========================================================

// Ambassador programme: /api/amb/* counting + Telegram bot (primary only). See scripts/ambassadors.ts.
setupAmbassadors(app, { dataDir: DATA_DIR, isPrimary: SERVER_ROLE === 'primary' });
// «گزارش مشکل»: /api/report (stored in data/reports.jsonl, forwarded to bot admins). See scripts/feedback.ts.
setupFeedback(app, { dataDir: DATA_DIR, isPrimary: SERVER_ROLE === 'primary' });
setupGalleryInfoRelay(app, { enabled: SERVER_ROLE === 'mirror', primaryHost: process.env.PRIMARY_DOMAIN || 'artgasht.com' });
// Short share links: /api/short + /s/<code> (own shortener, redirects only to this site). See scripts/shortlinks.ts.
setupShortLinks(app, { dataDir: DATA_DIR });

// Health check endpoint (exposing role, admin state, running version, sync status)
app.get('/health', (req, res) => {
  const galleries = getVisibleGalleries();
  const buildInfo = getBuildVersionInfo();
  const runningVersion = buildInfo?.sha ? `${APP_VERSION} (${buildInfo.sha.slice(0, 7)})` : APP_VERSION;
  res.json({
    status: 'ok',
    appName: 'آرت‌گشت',
    version: APP_VERSION,
    runningVersion,
    commitSha: buildInfo?.sha || null,
    serverRole: SERVER_ROLE, // 'primary' | 'mirror'
    adminEnabled: isAdminAllowed(),
    adminConfigured: ADMIN_CREDENTIALS_OK,
    isStandalone: isStandaloneMode(),
    scraperEnabled: SCRAPER_ENABLED,
    lastSyncFromPrimary: getLastSyncTime(),
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || 'development',
    totalGalleries: galleries.length,
    activeExhibitionsCount: syncState.activeExhibitionsCount,
    ambassadors: ambassadorStatus()
  });
});

// Client runtime configuration
app.get('/api/config', (req, res) => {
  res.json({
    appName: 'آرت‌گشت',
    version: APP_VERSION,
    serverRole: SERVER_ROLE,
    // adminEnabled / isStandalone are no longer published (security report, 17 Azar 1405);
    // the login endpoint itself refuses when the panel is off.
    neshanKey: getNeshanKey(req.headers.host || '')
  });
});

// Security & SEO: Ensure all admin API endpoints send noindex robots headers
app.use('/api/admin', (req, res, next) => {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  next();
});

// Serve galleries list
app.get('/api/galleries', (req, res) => {
  res.json(getVisibleGalleries().map(stripSourceLinks));
});

// Admin Login (with rate-limiting)
app.post('/api/admin/login', (req, res) => {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  const rateCheck = checkRateLimit(clientIp);

  if (!rateCheck.allowed) {
    return res.status(429).json({
      success: false,
      error: `تعداد تلاش‌های ناموفق بیش از حد مجاز است. لطفاً ${rateCheck.remainingSeconds} ثانیه دیگر مجدداً تلاش کنید.`
    });
  }

  if (!ADMIN_CREDENTIALS_OK) {
    return res.status(403).json({
      success: false,
      error: 'پنل مدیریت روی این سرور فعال نیست.'
    });
  }

  if (!isAdminAllowed()) {
    return res.status(403).json({
      success: false,
      error: 'پنل مدیریت روی این سرور فعال نیست.'
    });
  }

  const { username, password } = req.body || {};
  // Check both every time (no early exit) so the answer time does not tell which one was wrong.
  const userOk = typeof username === 'string' && safeEqual(username, ADMIN_USERNAME);
  const passOk = typeof password === 'string' && password !== '' && safeEqual(password, ADMIN_PASSWORD);
  if (!userOk || !passOk) {
    recordFailedLogin(clientIp);
    return res.status(401).json({ success: false, error: 'نام کاربری یا رمز عبور نادرست است' });
  }

  recordSuccessfulLogin(clientIp);
  res.json({ success: true, token: generateAdminToken() });
});

// The scraper runs in a child process that reads galleries.json, works for a while and
// writes it back. An admin save in between would be silently overwritten, so writes wait.
function rejectIfSyncing(req: express.Request, res: express.Response, next: express.NextFunction) {
  if (syncState.isSyncing) {
    return res.status(409).json({ error: 'همگام‌سازی خودکار نمایشگاه‌ها در حال انجام است. لطفاً یک دقیقه دیگر دوباره ذخیره کنید.' });
  }
  next();
}

// Admin: Add Gallery / Exhibition
app.post('/api/admin/galleries', verifyAdminAuth, rejectIfSyncing, (req, res) => {
  const newGallery = req.body;
  if (!newGallery || !newGallery.name) {
    return res.status(400).json({ error: 'نام نگارخانه الزامی است' });
  }
  const galleries = getGalleries();
  const maxId = galleries.reduce((max, g) => (typeof g.id === 'number' && g.id > max ? g.id : max), 1000);
  const nowIso = new Date().toISOString();

  const { deleted: _d, deletedAt: _da, ...cleanGallery } = newGallery;
  const created = {
    ...cleanGallery,
    id: maxId + 1,
    city: newGallery.city || 'tehran',
    cityFa: newGallery.cityFa || 'تهران',
    updatedAt: nowIso
  };

  galleries.unshift(created);
  saveGalleries(galleries);
  console.log(`[Admin] Added new gallery: "${created.name}" (ID: ${created.id}) on ${SERVER_ROLE}`);
  res.status(201).json(created);
});

// Admin: Update Gallery / Exhibition
app.put('/api/admin/galleries/:id', verifyAdminAuth, rejectIfSyncing, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const { deleted: _ignoredDeleted, deletedAt: _ignoredDeletedAt, ...updates } = req.body || {};
  const galleries = getGalleries();
  const index = galleries.findIndex((g) => g.id === id && !g.deleted);

  if (index === -1) {
    return res.status(404).json({ error: 'نگارخانه مورد نظر یافت نشد' });
  }

  const nowIso = new Date().toISOString();
  galleries[index] = {
    ...galleries[index],
    ...updates,
    id,
    updatedAt: nowIso
  };

  saveGalleries(galleries);
  console.log(`[Admin] Updated gallery ID ${id}: "${galleries[index].name}" on ${SERVER_ROLE}`);
  res.json(galleries[index]);
});

// Admin: Delete Gallery
app.delete('/api/admin/galleries/:id', verifyAdminAuth, rejectIfSyncing, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const galleries = getGalleries();
  const index = galleries.findIndex((g) => g.id === id && !g.deleted);

  if (index === -1) {
    return res.status(404).json({ error: 'نگارخانه مورد نظر یافت نشد' });
  }

  // Soft delete: keeps the record so the delete replicates to the mirror and is not
  // brought back by the seed bundled in the next deploy.
  const nowIso = new Date().toISOString();
  galleries[index] = { ...galleries[index], deleted: true, deletedAt: nowIso, updatedAt: nowIso };
  saveGalleries(galleries);
  console.log(`[Admin] Deleted gallery ID ${id} on ${SERVER_ROLE}`);
  res.json({ success: true, message: 'نگارخانه با موفقیت حذف گردید' });
});

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

function detectImageExtension(buf: Buffer): 'jpg' | 'png' | 'webp' | 'gif' | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'webp';
  const head = buf.subarray(0, 6).toString('ascii');
  if (head === 'GIF87a' || head === 'GIF89a') return 'gif';
  return null;
}

// Admin: Upload Image (Stored in persistent data/uploads/)
app.post('/api/admin/upload', verifyAdminAuth, (req, res) => {
  try {
    const { filename, base64Data } = req.body || {};
    if (!base64Data) {
      return res.status(400).json({ error: 'داده تصویر ارسال نشده است' });
    }

    if (typeof base64Data !== 'string') {
      return res.status(400).json({ error: 'داده تصویر نامعتبر است' });
    }
    const matches = base64Data.match(/^data:[^;]+;base64,(.+)$/s);
    const buffer = Buffer.from(matches ? matches[1] : base64Data, 'base64');

    // Decide the type from the file's own bytes, never from what the client claims.
    // Only raster images are accepted (no SVG/HTML, which could run scripts on our domain).
    const safeExt = detectImageExtension(buffer);
    if (!safeExt) {
      return res.status(415).json({ error: 'فقط تصویر JPG، PNG، WebP یا GIF قابل آپلود است' });
    }
    if (buffer.length > MAX_UPLOAD_BYTES) {
      return res.status(413).json({ error: 'حجم تصویر نباید بیشتر از ۱۰ مگابایت باشد' });
    }

    const safeName = `poster_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.${safeExt}`;
    const filePath = path.join(UPLOADS_DIR, safeName);

    fs.writeFileSync(filePath, buffer);
    console.log(`[Upload] Image saved: ${safeName} on ${SERVER_ROLE}`);
    res.json({ success: true, url: `/uploads/${safeName}` });
  } catch (err: any) {
    console.error('[Upload] Error saving image:', err.message);
    res.status(500).json({ error: `خطا در ذخیره تصویر: ${err.message}` });
  }
});

// Serve persistent uploads statically
app.use(
  '/uploads',
  express.static(UPLOADS_DIR, {
    setHeaders: (res) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; sandbox");
    }
  })
);

// Upstream sync status & manual trigger. The public answer only says when data was last
// refreshed; the details (sources, schedule, AI provider counts) are for the admin.
app.get('/api/sync-status', (req, res) => {
  res.json({
    lastSyncTime: syncState.lastSyncTime,
    lastSyncStatus: syncState.lastSyncStatus,
    isSyncing: syncState.isSyncing,
    // why the direct read failed (null when it worked), so a broken relay can be seen from outside
    upstreamError: ((readSyncReport() as { upstreamError?: string | null }).upstreamError ?? null)?.slice(0, 200) ?? null
  });
});

app.get('/api/admin/sync-status', verifyAdminAuth, (req, res) => {
  res.json({
    scraperEnabled: SCRAPER_ENABLED,
    lastSyncTime: syncState.lastSyncTime,
    lastSyncStatus: syncState.lastSyncStatus,
    lastSource: syncState.lastSource,
    activeExhibitionsCount: syncState.activeExhibitionsCount,
    isSyncing: syncState.isSyncing,
    scheduleDescription: syncState.scheduleDescription,
    // counts per evidence source (admin/text/statement/vision/unknown) from the last sync; no secrets
    medium: readSyncReport().medium ?? null
  });
});

app.post('/api/sync-now', verifyAdminAuth, async (req, res) => {
  if (!SCRAPER_ENABLED) {
    return res.status(400).json({ error: 'اسکرپر روی این سرور غیرفعال است' });
  }
  const result = await syncExhibitions();
  res.json(result);
});

// Phone bridge: galleryinfo.ir is reachable from inside Iran but not from this server.
// A bookmarklet run on galleryinfo.ir (in Pedram's phone browser) reads GetMoreEvents there and
// submits it here as a normal form POST (no CORS needed). Protected by the admin password and
// the same per-IP lockout as the admin login. Answers with a small HTML page.
function escapeHtml(s: string): string {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}

function bridgePage(res: express.Response, status: number, title: string, message: string) {
  res
    .status(status)
    .setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'")
    .setHeader('X-Robots-Tag', 'noindex')
    .type('html')
    .send(`<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(title)}</title></head><body style="font-family:Tahoma,sans-serif;padding:24px;line-height:1.9;max-width:560px;margin:auto"><h2>${escapeHtml(title)}</h2><p>${escapeHtml(message)}</p><p><a href="/">بازگشت به آرت‌گشت</a></p></body></html>`);
}

// ── Posters from the browser bridge (11 Dey 1405) ─────────────────────────────────────────────
// galleryinfo.ir does not answer servers outside Iran, so new posters never reach the image cache.
// The bridge bookmarklet (run on galleryinfo.ir inside Iran) asks which posters are missing,
// fetches them same-origin and posts them with the events; we write them into the proxy cache.
function imageCachePathFor(url: string): string {
  const hash = crypto.createHash('sha256').update(url).digest('hex').slice(0, 24);
  // Must match /api/image-proxy exactly (it keeps a #fragment in the extension).
  const ext = path.extname(url.split('?')[0]) || '.jpg';
  return path.join(IMAGE_CACHE_DIR, `${hash}${ext}`);
}

function galleryinfoPosterUrls(): string[] {
  let galleries: any[] = [];
  try {
    galleries = JSON.parse(fs.readFileSync(GALLERIES_FILE, 'utf-8'));
  } catch {
    return [];
  }
  const out = new Set<string>();
  for (const g of Array.isArray(galleries) ? galleries : []) {
    if (!g || g.deleted) continue;
    for (const u of [g.activeExhibition?.poster, g.activeExhibition?.posterSmall, g.posterImage, g.posterSmall]) {
      if (typeof u === 'string' && /^https?:\/\/galleryinfo\.ir\//.test(u)) out.add(u);
    }
  }
  return [...out];
}

const pathOfUrl = (u: string) => {
  try {
    return new URL(u).pathname;
  } catch {
    return '';
  }
};

function missingGalleryinfoPosterPaths(): string[] {
  const paths = new Set<string>();
  for (const u of galleryinfoPosterUrls()) {
    if (!fs.existsSync(imageCachePathFor(u)) && !bundledGalleryinfoPoster(u)) {
      const p = pathOfUrl(u);
      if (p.startsWith('/Images/')) paths.add(p);
    }
  }
  return [...paths].slice(0, 80);
}

function saveBridgePosters(raw: unknown): number {
  if (typeof raw !== 'string' || !raw) return 0;
  let map: Record<string, unknown>;
  try {
    map = JSON.parse(raw);
  } catch {
    return 0;
  }
  if (!map || typeof map !== 'object') return 0;
  const urls = galleryinfoPosterUrls();
  let saved = 0;
  for (const [p, dataUrl] of Object.entries(map).slice(0, 120)) {
    if (!p.startsWith('/Images/') || typeof dataUrl !== 'string') continue;
    const m = dataUrl.match(/^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/);
    if (!m) continue;
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length < 200 || buf.length > 4 * 1024 * 1024) continue;
    const isJpeg = buf[0] === 0xff && buf[1] === 0xd8;
    const isPng = buf[0] === 0x89 && buf[1] === 0x50;
    const isWebp = buf.slice(8, 12).toString() === 'WEBP';
    if (!isJpeg && !isPng && !isWebp) continue;
    let wrote = false;
    for (const u of urls) {
      if (pathOfUrl(u) !== p) continue;
      try {
        fs.writeFileSync(imageCachePathFor(u), buf);
        wrote = true;
      } catch (e: any) {
        console.warn('[Bridge] poster write failed', e?.message);
      }
    }
    if (wrote) saved++;
  }
  return saved;
}

// Public list of poster paths the server could not fetch (no secrets: these are public URLs).
app.get('/api/missing-posters', (_req, res) => {
  res.setHeader('Access-Control-Allow-Origin', 'https://galleryinfo.ir');
  res.setHeader('Cache-Control', 'no-store');
  res.json({ paths: missingGalleryinfoPosterPaths() });
});

app.post('/api/admin/galleryinfo-import', express.urlencoded({ extended: false, limit: '40mb' }), async (req, res) => {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  const rateCheck = checkRateLimit(clientIp);
  if (!rateCheck.allowed) {
    return bridgePage(res, 429, 'تلاش زیاد', `تعداد تلاش‌های ناموفق زیاد بود. ${rateCheck.remainingSeconds} ثانیه دیگر دوباره امتحان کن.`);
  }
  if (!ADMIN_CREDENTIALS_OK || !isAdminAllowed()) {
    return bridgePage(res, 403, 'غیرفعال', 'پنل مدیریت روی این سرور فعال نیست.');
  }
  if (!SCRAPER_ENABLED) {
    return bridgePage(res, 400, 'غیرفعال', 'همگام‌سازی روی این سرور غیرفعال است.');
  }
  const { username, password, events } = (req.body || {}) as { username?: unknown; password?: unknown; events?: unknown };
  const userOk = typeof username === 'string' && safeEqual(username, ADMIN_USERNAME);
  const passOk = typeof password === 'string' && password !== '' && safeEqual(password, ADMIN_PASSWORD);
  if (!userOk || !passOk) {
    recordFailedLogin(clientIp);
    return bridgePage(res, 401, 'ورود نادرست', 'نام کاربری یا رمز مدیریت درست نبود.');
  }
  recordSuccessfulLogin(clientIp);

  let list: unknown;
  try {
    list = JSON.parse(typeof events === 'string' ? events : '');
  } catch {
    return bridgePage(res, 400, 'داده نامعتبر', 'داده‌ی ارسالی خوانده نشد. صفحه‌ی galleryinfo.ir را کامل باز کن و دوباره بزن.');
  }
  if (!Array.isArray(list) || list.length === 0 || list.length > 1000) {
    return bridgePage(res, 400, 'داده نامعتبر', 'هیچ نمایشگاهی در داده‌ی ارسالی نبود.');
  }

  const importFile = path.join(DATA_DIR, 'galleryinfo-import.json');
  try {
    fs.writeFileSync(importFile, JSON.stringify(list), 'utf-8');
    const result = await syncExhibitions({ eventsFile: importFile });
    if (!result.success) {
      return bridgePage(res, 500, 'به‌روزرسانی نشد', result.error || 'خطای ناشناخته');
    }
    console.log(`[Bridge] Imported ${list.length} galleryinfo events from a browser`);
    const savedPosters = saveBridgePosters((req.body as any)?.posters);
    const stillMissing = missingGalleryinfoPosterPaths().length;
    return bridgePage(
      res,
      200,
      'به‌روز شد ✓',
      `${list.length} نمایشگاه از گالری‌اینفو دریافت شد؛ الان ${result.count} نمایشگاه فعال روی سایت است. ${savedPosters} پوستر ذخیره شد${stillMissing ? `؛ ${stillMissing} پوستر هنوز نیست` : ''}.`
    );
  } finally {
    fs.rm(importFile, { force: true }, () => {});
  }
});

const GALLERYINFO_RELAY_URL = (process.env.GALLERYINFO_RELAY_URL || '').trim().replace(/\/+$/, '');
const GALLERYINFO_RELAY_TOKEN = (process.env.GALLERYINFO_RELAY_TOKEN || '').trim();

function fetchUpstreamImage(targetUrl: string): Promise<Response> {
  const isGalleryInfo = targetUrl.startsWith('https://galleryinfo.ir/') || targetUrl.startsWith('http://galleryinfo.ir/');
  const headers: Record<string, string> = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
  };
  if (isGalleryInfo && GALLERYINFO_RELAY_URL) {
    const u = new URL(targetUrl);
    if (GALLERYINFO_RELAY_TOKEN) {
      headers['X-Relay-Token'] = GALLERYINFO_RELAY_TOKEN;
    }
    return fetch(`${GALLERYINFO_RELAY_URL}/?path=${encodeURIComponent(u.pathname)}`, {
      headers,
      signal: AbortSignal.timeout(10000)
    });
  }
  if (isGalleryInfo) {
    headers['Referer'] = 'https://galleryinfo.ir/';
  }
  return fetch(targetUrl, {
    headers,
    signal: AbortSignal.timeout(6000)
  });
}

function isAllowedProxyImageUrl(targetUrl: string): boolean {
  if (!targetUrl || typeof targetUrl !== 'string') return false;
  return (
    targetUrl.startsWith('https://galleryinfo.ir/') ||
    targetUrl.startsWith('http://galleryinfo.ir/') ||
    targetUrl.startsWith('https://darz-public.s3.ir-thr-at1.arvanstorage.ir/') ||
    targetUrl.startsWith('https://darz.art/pub/')
  );
}

// Proxy external gallery posters with persistent disk cache & immutable Cache-Control
function bundledGalleryinfoPoster(url: string): string | null {
  const m = String(url || '').match(/^https?:\/\/galleryinfo\.ir\/Images\/Events\/Event(?:Small)?_(\d+)\.jpg/i);
  if (!m) return null;
  for (const base of [path.join(process.cwd(), 'dist'), path.join(process.cwd(), 'public')]) {
    const f = path.join(base, 'assets', 'events', 'gi', `Event_${m[1]}.jpg`);
    if (fs.existsSync(f)) return f;
  }
  return null;
}

app.get('/api/image-proxy', async (req, res) => {
  // `p` is a path on the poster source, so its name never appears in the page.
  const targetUrl = typeof req.query.p === 'string'
    ? `https://galleryinfo.ir/${req.query.p.replace(/^\/+/, '')}`
    : (req.query.url as string);
  if (!isAllowedProxyImageUrl(targetUrl)) {
    return res.status(400).send('Invalid image URL');
  }

  // Safe hashed disk cache filename
  const hash = crypto.createHash('sha256').update(targetUrl).digest('hex').slice(0, 24);
  const ext = path.extname(targetUrl.split('?')[0]) || '.jpg';
  const cachedFilePath = path.join(IMAGE_CACHE_DIR, `${hash}${ext}`);

  // Serve directly from persistent SSD disk cache (<10ms response time!)
  if (fs.existsSync(cachedFilePath)) {
    const contentType = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    return res.sendFile(cachedFilePath);
  }

  // Bundled copies of galleryinfo posters (public/assets/events/gi/Event_<id>.jpg), fetched from
  // inside Iran when the server cannot reach galleryinfo.ir. EventSmall_<id> uses the same file.
  const bundled = bundledGalleryinfoPoster(targetUrl);
  if (bundled) {
    fs.copyFile(bundled, cachedFilePath, () => {});
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    return res.sendFile(bundled);
  }

  try {
    const upstreamRes = await fetchUpstreamImage(targetUrl);
    if (!upstreamRes.ok) {
      return res.status(upstreamRes.status).send('Upstream image error');
    }
    const contentType = upstreamRes.headers.get('content-type') || 'image/jpeg';
    const buffer = Buffer.from(await upstreamRes.arrayBuffer());

    // Asynchronously save to persistent disk cache
    fs.writeFile(cachedFilePath, buffer, (err) => {
      if (err) console.warn('[ImageProxy] Failed to write cache file:', err.message);
    });

    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.send(buffer);
  } catch (err: any) {
    res.status(502).send('Error proxying image');
  }
});

// Prewarm top active exhibition images in background on server boot
async function prewarmTopImages() {
  try {
    if (!fs.existsSync(GALLERIES_FILE)) return;
    const raw = fs.readFileSync(GALLERIES_FILE, 'utf-8');
    const galleries = JSON.parse(raw);
    const urlsToWarm: string[] = [];
    for (const g of galleries) {
      if (g.activeExhibition?.poster) urlsToWarm.push(g.activeExhibition.poster);
      else if (g.posterImage) urlsToWarm.push(g.posterImage);
      else if (g.activeExhibition?.posterSmall) urlsToWarm.push(g.activeExhibition.posterSmall);
      else if (g.posterSmall) urlsToWarm.push(g.posterSmall);
      if (urlsToWarm.length >= 25) break;
    }
    for (const url of urlsToWarm) {
      if (!isAllowedProxyImageUrl(url)) continue;
      const hash = crypto.createHash('sha256').update(url).digest('hex').slice(0, 24);
      const ext = path.extname(url.split('?')[0]) || '.jpg';
      const cachedFilePath = path.join(IMAGE_CACHE_DIR, `${hash}${ext}`);
      if (!fs.existsSync(cachedFilePath)) {
        try {
          const resp = await fetchUpstreamImage(url);
          if (resp.ok) {
            const buf = Buffer.from(await resp.arrayBuffer());
            fs.writeFileSync(cachedFilePath, buf);
          }
        } catch (_) {}
      }
    }
    console.log('[ImageCache] Pre-warmed top exhibition images on local disk');
  } catch (e: any) {
    console.warn('[ImageCache] Pre-warm notice:', e.message);
  }
}

function localizeHtmlForEn(html: string): string {
  return html
    .replace('<html lang="fa" dir="rtl">', '<html lang="en" dir="ltr">')
    .replace('<link rel="canonical" href="https://artgasht.com/" />', '<link rel="canonical" href="https://artgasht.com/en" />')
    .replace(
      '<title>آرت‌گشت | مسیریاب هوشمند گالری‌های هنری</title>',
      '<title>Art Gasht | Smart Art Gallery Route Planner</title>'
    )
    .replace(
      'content="برنامه‌ریزی و بهینه‌سازی بهترین مسیر بازدید از گالری‌های هنری با نقشه دقیق و تخمین ترافیک تهران"',
      'content="Plan and optimize the best Tehran art gallery route with opening hours, live map, and traffic estimates."'
    )
    .replace(
      '<meta name="application-name" content="آرت‌گشت" />',
      '<meta name="application-name" content="Art Gasht" />'
    )
    .replace(
      '<meta name="apple-mobile-web-app-title" content="آرت‌گشت" />',
      '<meta name="apple-mobile-web-app-title" content="Art Gasht" />'
    )
    .replace(
      'content="آرت‌گشت | مسیریاب هوشمند گالری‌های هنری"',
      'content="Art Gasht | Smart Art Gallery Route Planner"'
    )
    .replace(
      'content="برنامه‌ریزی و بهینه‌سازی بهترین مسیر بازدید از گالری‌های هنری با نقشه دقیق و تخمین ترافیک تهران"',
      'content="Plan and optimize the best Tehran art gallery route with opening hours, live map, and traffic estimates."'
    )
    .replace('<meta property="og:url" content="https://artgasht.com/" />', '<meta property="og:url" content="https://artgasht.com/en" />')
    .replace('<meta property="og:site_name" content="آرت‌گشت" />', '<meta property="og:site_name" content="Art Gasht" />')
    .replace('<meta property="og:locale" content="fa_IR" />', '<meta property="og:locale" content="en_US" />')
    .replace('<meta property="og:locale:alternate" content="en_US" />', '<meta property="og:locale:alternate" content="fa_IR" />')
    .replace('content="آرت‌گشت: نمایشگاه‌های این هفتهٔ تهران روی یک نقشه"', 'content="Art Gasht: this week\'s Tehran art exhibitions on one map"')
    .replace(/direction: rtl;/g, 'direction: ltr;')
    .replace(/text-align: right;/g, 'text-align: left;')
    .replace(/مسیریاب هوشمند گالری‌های هنری/g, 'Smart Art Gallery Route Planner')
    .replace(/بارگذاری بیش از حد طول کشید/g, 'Loading is taking longer than expected')
    .replace(/بارگذاری مجدد و پاک‌سازی حافظه موقت/g, 'Reload & Clear Cache')
    .replace('مسیرهای پیشنهادی تهران', 'Curated Tehran Routes')
    .replace(
      'مسیرهای منتخب و پیوسته برای گالری‌گردی بهینه با کمترین زمان و فاصله در محله‌های هنری تهران',
      'Curated continuous art walks with minimal travel distance across Tehran gallery hubs.'
    )
    .replace('بهترین مسیر آرت‌گشت در تهران', 'Best Art Gallery Route in Tehran')
    .replace(
      'گالری‌های مورد نظر خود را انتخاب کنید تا بهترین مسیر با احتساب ترافیک تهران به شما پیشنهاد شود.',
      'Select your favorite galleries to get an optimized itinerary with opening hours and traffic estimates.'
    );
}

// Full-Stack Server Initialization (Vite in dev, static dist in prod)
async function startServer() {
  const isDev = process.env.NODE_ENV !== 'production';

  // Normalize /en/ trailing slash -> /en (check req.path directly so Express non-strict routing never loops /en -> /en)
  app.use((req, res, next) => {
    if (req.method === 'GET' && req.path === '/en/') {
      const qs = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
      res.redirect(302, `/en${qs}`);
      return;
    }
    next();
  });

  // Rewrite /en/<asset> (e.g. when visiting /en/privacy) so relative ./asset paths always resolve
  app.use((req, _res, next) => {
    if (req.url.startsWith('/en/')) {
      const rest = req.url.slice(3);
      const cleanPath = rest.split('?')[0];
      if (
        cleanPath.startsWith('/assets/') ||
        cleanPath.startsWith('/icons/') ||
        cleanPath.startsWith('/fonts/') ||
        cleanPath.startsWith('/screenshots/') ||
        cleanPath.startsWith('/.well-known/') ||
        /\.[a-z0-9]{2,5}$/i.test(cleanPath)
      ) {
        req.url = rest;
      }
    }
    next();
  });

  if (isDev) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });

    app.get(['/en', '/en/privacy', '/en/privacy/'], async (req, res, next) => {
      try {
        const rawHtml = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(localizeHtmlForEn(transformed));
      } catch (e) {
        next(e);
      }
    });

    app.use(vite.middlewares);
    console.log('[Server] Vite middleware mounted for development');
  } else {
    const distPath = path.join(__dirname, 'dist');
    const sendSpaHtml = (req: express.Request, res: express.Response, notFound = false, adminPage = false) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      const indexFile = path.join(distPath, 'index.html');
      let html = fs.readFileSync(indexFile, 'utf-8');
      if (req.path === '/en' || req.path.startsWith('/en/')) html = localizeHtmlForEn(html);
      // One canonical URL per page (/, /en, /privacy, /en/privacy), so search engines keep FA and EN apart
      const cleanPath = req.path.replace(/\/+$/, '') || '/';
      html = html.replace(
        /<link rel="canonical" href="[^"]*" \/>/,
        `<link rel="canonical" href="https://artgasht.com${cleanPath === '/' ? '/' : cleanPath}" />`
      );
      if (adminPage) {
        html = html
          .replace('<head>', '<head>\n    <meta name="robots" content="noindex, nofollow, noarchive" />')
          .replace('</head>', '    <script>window.__AG_ADMIN__ = true;</script>\n  </head>')
          .replace(/<link rel="canonical"[^>]*>/, '');
      } else if (notFound) {
        // Unknown address: real 404 for search engines; the app still loads so people are not stuck.
        html = html.replace('<head>', '<head>\n    <meta name="robots" content="noindex" />');
        res.status(404);
      } else if (cleanPath === '/' || cleanPath === '/en') {
        try {
          html = html.replace('</head>', `    ${buildEventsJsonLd(getVisibleGalleries(), new Date(), cleanPath === '/en')}\n  </head>`);
        } catch (e: any) {
          console.warn('[SEO] JSON-LD skipped:', e?.message);
        }
      }
      res.type('html').send(html);
    };

    app.get('/sitemap.xml', (_req, res) => {
      let lastMod = new Date().toISOString();
      try {
        lastMod = fs.statSync(GALLERIES_FILE).mtime.toISOString();
      } catch {}
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.type('application/xml').send(buildSitemap(lastMod));
    });

    app.get(['/.well-known/security.txt', '/security.txt'], (_req, res) => {
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.type('text/plain').send(buildSecurityTxt());
    });

    // Explicit handler for Google Play Trusted Web Activity (TWA) Digital Asset Links
    app.get('/.well-known/assetlinks.json', (_req, res) => {
      const assetlinksFile = path.join(distPath, '.well-known', 'assetlinks.json');
      if (fs.existsSync(assetlinksFile)) {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        return res.sendFile(assetlinksFile);
      }
      res.setHeader('Content-Type', 'application/json');
      res.json([]);
    });

    // Explicit handler for Apple Universal Links (Apple App Site Association - AASA)
    app.get(['/.well-known/apple-app-site-association', '/.well-known/apple-app-site-association.json', '/apple-app-site-association'], (_req, res) => {
      const aasaFile = path.join(distPath, '.well-known', 'apple-app-site-association');
      if (fs.existsSync(aasaFile)) {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        return res.sendFile(aasaFile);
      }
      res.setHeader('Content-Type', 'application/json');
      res.json({
        applinks: {
          apps: [],
          details: [{ appID: "TEAMID.com.artgasht.app", paths: ["*"] }]
        },
        webcredentials: {
          apps: ["TEAMID.com.artgasht.app"]
        }
      });
    });

    // Style guide: a standalone page in public/styleguide (not part of the SPA), kept out of search
    app.get(['/styleguide', '/styleguide/'], (_req, res) => {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distPath, 'styleguide', 'index.html'));
    });

    // Privacy Policy & English routes
    app.get(['/', '/index.html', '/privacy', '/privacy/', '/en', '/en/privacy', '/en/privacy/'], (req, res) => {
      sendSpaHtml(req, res);
    });

    // The admin page: only at the secret address, and only on a server where the panel is on.
    // The flag below is the only thing that makes the app open the login box.
    if (ADMIN_PATH_OK) {
      app.get([`/${ADMIN_PATH}`, `/${ADMIN_PATH}/`], (req, res) => {
        if (!isAdminAllowed()) {
          res.status(404).type('text/plain').send('Not found');
          return;
        }
        res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
        res.setHeader('Referrer-Policy', 'no-referrer');
        sendSpaHtml(req, res, false, true);
      });
    }

    // Serve static files with proper caching headers (and dotfiles allowed for .well-known)
    app.use(express.static(distPath, {
      dotfiles: 'allow',
      setHeaders: (res, filePath) => {
        const norm = filePath.replace(/\\/g, '/');
        if (norm.endsWith('/index.html') || norm.endsWith('/sw.js') || norm.endsWith('/manifest.json')) {
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          res.setHeader('Pragma', 'no-cache');
          res.setHeader('Expires', '0');
        } else if (norm.includes('/assets/') || norm.includes('/fonts/') || norm.includes('/icons/') || norm.includes('/favicon')) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        }
      }
    }));

    // If an asset in /assets/ is missing, return 404 rather than index.html
    // This prevents index.html from being evaluated as JS/CSS which causes syntax errors
    app.use('/assets', (_req, res) => {
      res.status(404).type('text/plain').send('Asset not found');
    });

    // SPA fallback: ONLY for navigation requests (HTML)
    app.get('*', (req, res) => {
      const ext = path.extname(req.path);
      if (ext && ext !== '.html') {
        res.status(404).type('text/plain').send('Not found');
        return;
      }
      sendSpaHtml(req, res, !isKnownPage(req.path));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Server] Running on http://0.0.0.0:${PORT} [Role: ${SERVER_ROLE.toUpperCase()}]`);
    console.log(`[Server] Admin Allowed: ${isAdminAllowed()} (Standalone: ${isStandaloneMode()})`);
    console.log(`[Server] Persistent data directory: ${DATA_DIR}`);

    // Prewarm image cache after server start
    setTimeout(() => {
      prewarmTopImages();
    }, 2000);
    setTimeout(fillMissingPosters, 20000);
  });
}

startServer();
