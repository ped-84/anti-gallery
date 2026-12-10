'use strict';
/**
 * Fill posters the server cannot fetch from galleryinfo.ir (blocked outside Iran) with the same
 * show's poster from darz.art (ArvanCloud storage, reachable from Frankfurt). Writes into the
 * /api/image-proxy cache under the galleryinfo URL's own key, so the data and UI stay unchanged.
 * Also uses @galleryinfo_ir Telegram posts, which carry the galleryinfo event id (exact match).
 * Match: same gallery (darz-source resolves darz venues to our gallery ids) and same title,
 * or, if titles differ, the only darz show of that gallery with the same opening day.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const darz = require('./darz-source.cjs');
const telegram = require('./telegram-source.cjs');

function imageCachePath(cacheDir, url) {
  // Must match /api/image-proxy exactly (keeps a #fragment in the extension).
  const hash = crypto.createHash('sha256').update(url).digest('hex').slice(0, 24);
  const ext = path.extname(url.split('?')[0]) || '.jpg';
  return path.join(cacheDir, `${hash}${ext}`);
}

const norm = (t) =>
  String(t || '')
    .replace(/[‌‏​\s]+/g, '')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[«»"'()\-–_|/\\:،,.!؟?]+/g, '')
    .toLowerCase();

const isGi = (u) => typeof u === 'string' && /^https?:\/\/galleryinfo\.ir\//.test(u);

function findMissing(galleries, cacheDir) {
  const out = [];
  for (const g of galleries || []) {
    const x = g && !g.deleted && g.activeExhibition;
    if (!x) continue;
    const urls = [x.poster, x.posterSmall].filter(isGi);
    const missing = urls.filter((u) => !fs.existsSync(imageCachePath(cacheDir, u)));
    if (missing.length) out.push({ gallery: g, ex: x, urls: missing });
  }
  return out;
}

function matchDarz(item, events) {
  const gid = item.gallery.id;
  const mine = events.filter((e) => e.GalleryId === gid && e.Poster1);
  if (!mine.length) return null;
  const t = norm(item.ex.title);
  const byTitle = mine.find((e) => {
    const et = norm(e.Title);
    return t && et && (et === t || et.includes(t) || t.includes(et));
  });
  if (byTitle) return byTitle;
  const day = String(item.ex.openingDate || '').match(/(\d+|[۰-۹]+)\s+(\S+)/);
  const sameDay = day ? mine.filter((e) => String(e.SD) === day[1] && String(e.SMN || '').trim() === day[2]) : [];
  return sameDay.length === 1 ? sameDay[0] : null;
}

async function fillMissingPostersFromDarz({ galleriesFile, cacheDir, dryRun = false, darzEvents = null, log = console.log }) {
  let galleries = [];
  try {
    galleries = JSON.parse(fs.readFileSync(galleriesFile, 'utf-8'));
  } catch {
    return { missing: 0, filled: 0 };
  }
  const missing = findMissing(galleries, cacheDir);
  if (!missing.length) return { missing: 0, filled: 0 };
  let events = darzEvents;
  if (!events) {
    try {
      events = (await darz.fetchDarzEvents({ existingGalleries: galleries })).events || [];
    } catch (e) {
      log(`[DarzPosters] darz unavailable: ${e.message}`);
      events = [];
    }
  }
  let tgPhotoById = new Map();
  if (!darzEvents) {
    try {
      const tg = await telegram.fetchTelegramEvents({ maxAgeDays: 30, maxPages: 6, log: { log() {}, warn() {}, error() {} } });
      for (const e of tg.events || tg || []) if (e && e.Id > 0 && e._photo) tgPhotoById.set(e.Id, e._photo);
    } catch (e) {
      log(`[DarzPosters] telegram unavailable: ${e.message}`);
    }
  }
  let filled = 0;
  const report = [];
  for (const item of missing) {
    const tgPhoto = item.ex.eventId > 0 ? tgPhotoById.get(item.ex.eventId) : null;
    const ev = tgPhoto ? null : matchDarz(item, events);
    report.push(`${item.gallery.name} | ${item.ex.title} -> ${tgPhoto ? 'telegram' : ev ? ev.Poster1 : 'no match'}`);
    if ((!ev && !tgPhoto) || dryRun) continue;
    try {
      const buf = tgPhoto ? await telegram.downloadImage(tgPhoto) : await darz.downloadDarzImage(ev.Poster1);
      if (!buf || buf.length < 200) continue;
      fs.mkdirSync(cacheDir, { recursive: true });
      for (const u of item.urls) fs.writeFileSync(imageCachePath(cacheDir, u), buf);
      filled++;
    } catch (e) {
      log(`[DarzPosters] ${item.gallery.name}: ${e.message}`);
    }
  }
  log(`[DarzPosters] missing ${missing.length}, filled ${filled}${dryRun ? ' (dry run)' : ''}`);
  return { missing: missing.length, filled, report };
}

module.exports = { fillMissingPostersFromDarz, matchDarz, findMissing };
