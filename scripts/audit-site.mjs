/**
 * Live-site audit: checks the public surface of artgasht.com from the outside, the way a search
 * engine, a security scanner or a careful visitor would. Plain Node 20, no dependencies.
 *
 *   node scripts/audit-site.mjs                      # https://artgasht.com
 *   node scripts/audit-site.mjs --base https://artgasht.com --version "بتا V 1.210" --md report.md
 *
 * Exit code 1 when an error-level check fails (so a scheduled run shows red).
 */
import fs from 'node:fs';
import tls from 'node:tls';

const args = process.argv.slice(2);
const arg = (n, d) => {
  const i = args.indexOf(n);
  return i >= 0 ? args[i + 1] : d;
};
const BASE = arg('--base', 'https://artgasht.com').replace(/\/+$/, '');
const HOST = new URL(BASE).host;
const EXPECT_VERSION = arg('--version');

const results = [];
const ok = (check, detail = '') => results.push({ level: 'ok', check, detail });
const bad = (level, check, detail) => results.push({ level, check, detail });

async function get(path, opts = {}) {
  const t0 = Date.now();
  const r = await fetch(path.startsWith('http') ? path : BASE + path, { redirect: 'manual', headers: { 'User-Agent': 'artgasht-audit' }, ...opts });
  const body = opts.method === 'HEAD' ? '' : await r.text();
  return { status: r.status, headers: r.headers, body, ms: Date.now() - t0 };
}

async function check(name, fn) {
  try {
    await fn();
  } catch (e) {
    bad('error', name, `خطا در اجرای چک: ${e.message}`);
  }
}

function tlsAccepts(version) {
  return new Promise((resolve) => {
    const s = tls.connect({ host: HOST, port: 443, servername: HOST, minVersion: version, maxVersion: version, ciphers: 'DEFAULT@SECLEVEL=0', timeout: 8000 }, () => {
      s.end();
      resolve(true);
    });
    s.on('error', () => resolve(false));
    s.on('timeout', () => {
      s.destroy();
      resolve(false);
    });
  });
}

await check('صفحه‌ها', async () => {
  for (const p of ['/', '/en', '/privacy', '/en/privacy']) {
    const r = await get(p);
    if (r.status !== 200) bad('error', 'صفحه‌ها', `${p} کد ${r.status} داد`);
    else if (r.ms > 3000) bad('warn', 'سرعت', `${p} در ${r.ms} میلی‌ثانیه آمد`);
  }
  for (const p of ['/admin', '/en/admin', '/?admin=1']) {
    const r = await get(p);
    if (r.body.includes('__AG_ADMIN__')) bad('error', 'امنیت: پنل مدیریت', `${p} صفحهٔ ورود مدیریت را باز می‌کند`);
  }
  const miss = await get('/no-such-page-audit');
  if (miss.status !== 404) bad('error', 'سئو: ۴۰۴', `صفحهٔ ناموجود کد ${miss.status} داد (باید ۴۰۴ باشد)`);
  else ok('سئو: ۴۰۴');
});

await check('هدرهای امنیتی', async () => {
  const r = await get('/');
  const h = r.headers;
  const need = {
    'strict-transport-security': 'HSTS',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'X-Frame-Options',
    'referrer-policy': 'Referrer-Policy'
  };
  for (const [k, label] of Object.entries(need)) h.get(k) ? ok(`هدر ${label}`) : bad('error', 'هدرهای امنیتی', `${label} نیست`);
  if (h.get('x-powered-by')) bad('error', 'هدرهای امنیتی', `X-Powered-By فرستاده می‌شود: ${h.get('x-powered-by')}`);
  if (h.get('content-security-policy')) ok('CSP');
  else if (h.get('content-security-policy-report-only')) bad('warn', 'هدرهای امنیتی', 'CSP فقط در حالت گزارش (Report-Only) است');
  else bad('error', 'هدرهای امنیتی', 'CSP نیست');
  const cc = (h.get('cache-control') || '').split(',').map((s) => s.trim());
  if (new Set(cc).size !== cc.length) bad('info', 'کش', `Cache-Control تکراری: ${h.get('cache-control')}`);
});

await check('ریدایرکت‌ها', async () => {
  const www = await get(BASE.replace('://', '://www.') + '/en?audit=1').catch((e) => ({ status: 0, headers: new Headers(), err: e.message }));
  const loc = www.headers.get('location') || '';
  if (www.status === 301 && loc.startsWith(`${BASE}/en`)) ok('www → دامنهٔ اصلی');
  else bad('error', 'سئو: www', `www.${HOST} کد ${www.status} داد${www.err ? ` (${www.err})` : ''}`);
  const http = await get(BASE.replace('https://', 'http://') + '/').catch(() => ({ status: 0, headers: new Headers() }));
  if ([301, 308].includes(http.status) && (http.headers.get('location') || '').startsWith('https://')) ok('http → https');
  else bad('error', 'امنیت: https', `http کد ${http.status} داد`);
});

await check('سئو', async () => {
  const sm = await get('/sitemap.xml');
  if (sm.status === 200 && sm.body.includes('<urlset')) ok('sitemap.xml');
  else bad('error', 'سئو', `sitemap.xml کد ${sm.status}`);
  const rb = await get('/robots.txt');
  if (!/Sitemap:\s*https?:\/\//i.test(rb.body)) bad('warn', 'سئو', 'robots.txt خط Sitemap ندارد');
  const home = await get('/');
  const og = home.body.match(/<meta property="og:image" content="([^"]+)"/);
  if (!og) bad('error', 'سئو', 'og:image در صفحهٔ اصلی نیست');
  else {
    const img = await get(og[1], { method: 'HEAD' });
    if (img.status !== 200 || !(img.headers.get('content-type') || '').startsWith('image/')) bad('error', 'سئو', `og:image باز نمی‌شود (${img.status})`);
    else ok('og:image');
  }
  for (const tag of ['og:url', 'og:title', 'og:description', 'twitter:card']) if (!home.body.includes(tag)) bad('warn', 'سئو', `${tag} نیست`);
  const ld = home.body.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  if (!ld) bad('error', 'سئو', 'JSON-LD نیست');
  else {
    const data = JSON.parse(ld[1]);
    const list = (data['@graph'] || []).find((x) => x['@type'] === 'ItemList');
    const n = list?.itemListElement?.length || 0;
    if (n < 5) bad('warn', 'سئو', `JSON-LD فقط ${n} نمایشگاه دارد`);
    else ok('JSON-LD', `${n} نمایشگاه`);
  }
  if (!home.body.includes('rel="canonical"')) bad('error', 'سئو', 'canonical نیست');
  const sec = await get('/.well-known/security.txt');
  if (sec.status !== 200 || !/Contact:/i.test(sec.body)) bad('warn', 'امنیت', 'security.txt نیست');
});

await check('API عمومی', async () => {
  const health = JSON.parse((await get('/health')).body);
  if (health.status !== 'ok') bad('error', 'سلامت', `/health: ${health.status}`);
  if (EXPECT_VERSION && health.version !== EXPECT_VERSION) bad('error', 'نسخه', `روی سایت ${health.version}، در مخزن ${EXPECT_VERSION}`);
  else ok('نسخه', health.version);
  const cfg = JSON.parse((await get('/api/config')).body);
  if ('adminEnabled' in cfg) bad('warn', 'امنیت', '/api/config هنوز adminEnabled را به همه می‌گوید');
  const st = JSON.parse((await get('/api/sync-status')).body);
  if ('lastSource' in st || 'medium' in st) bad('warn', 'امنیت', '/api/sync-status جزئیات داخلی را عمومی نشان می‌دهد');
  // Freshness: the server reads galleryinfo at least daily, so two silent days mean it stopped.
  const ageDays = (Date.now() - Date.parse(st.lastSyncTime)) / 86_400_000;
  if (!(ageDays < 2)) bad('error', 'تازگی داده', `آخرین همگام‌سازی: ${st.lastSyncTime}`);
  else if (!String(st.lastSyncStatus).startsWith('موفق')) bad('error', 'تازگی داده', `همگام‌سازی ناموفق: ${st.lastSyncStatus}`);
  else if (st.upstreamError) bad('error', 'تازگی داده', `galleryinfo خوانده نشد: ${st.upstreamError}`);
  else ok('تازگی داده', st.lastSyncTime);
  const sync = await get('/api/sync-now', { method: 'POST' });
  if (![401, 403].includes(sync.status)) bad('error', 'امنیت', `/api/sync-now بدون ورود کد ${sync.status} داد`);
  else ok('sync-now محافظت‌شده');
  for (const target of ['http://127.0.0.1/', 'http://169.254.169.254/latest/meta-data/', 'https://galleryinfo.ir.evil.example/x.jpg']) {
    const r = await get(`/api/image-proxy?url=${encodeURIComponent(target)}`);
    if (r.status !== 400) bad('error', 'امنیت: SSRF', `image-proxy آدرس ${target} را رد نکرد (${r.status})`);
  }
  ok('image-proxy فقط دامنه‌های مجاز');
  const g = await get('/api/galleries');
  const galleries = JSON.parse(g.body);
  const tehran = galleries.filter((x) => x.city === 'Tehran');
  const live = tehran.reduce((n, x) => n + (x.exhibitions || []).filter((e) => !e.isExpired).length, 0);
  if (g.ms > 2500) bad('warn', 'سرعت', `/api/galleries در ${g.ms} میلی‌ثانیه آمد`);
  if (tehran.length < 60) bad('error', 'داده', `فقط ${tehran.length} گالری تهران`);
  if (live < 15) bad('error', 'داده', `فقط ${live} نمایشگاه جاری (اسکرپر را چک کن)`);
  else ok('داده', `${tehran.length} گالری، ${live} نمایشگاه جاری`);
});

await check('TLS', async () => {
  if (!BASE.startsWith('https://')) return;
  let fine = true;
  for (const v of ['TLSv1', 'TLSv1.1']) if (await tlsAccepts(v)) { fine = false; bad('error', 'امنیت: TLS', `سرور ${v} را می‌پذیرد؛ فقط 1.2 و 1.3 بماند`); }
  if (!(await tlsAccepts('TLSv1.2'))) { fine = false; bad('error', 'امنیت: TLS', 'TLS 1.2 کار نمی‌کند'); }
  if (fine) ok('TLS', 'فقط 1.2 و بالاتر');
});

const rank = { error: 0, warn: 1, info: 2, ok: 3 };
results.sort((a, b) => rank[a.level] - rank[b.level]);
const icon = { error: '🔴', warn: '🟠', info: '⚪', ok: '✅' };
const n = (l) => results.filter((r) => r.level === l).length;
const md = [
  `## آدیت سایت ${HOST} — ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`,
  '',
  `خطا: **${n('error')}** · بررسی: **${n('warn')}** · سالم: ${n('ok')}`,
  '',
  '| | بخش | توضیح |',
  '|---|---|---|',
  ...results.map((r) => `| ${icon[r.level]} | ${r.check} | ${String(r.detail || '').replace(/\|/g, '/')} |`),
  ''
].join('\n');
if (arg('--md')) fs.writeFileSync(arg('--md'), md);
console.log(md);
process.exit(n('error') ? 1 : 0);
