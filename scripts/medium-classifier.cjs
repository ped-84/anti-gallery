/**
 * Exhibition medium detection for Art Gasht (آرت‌گشت).
 *
 * Runs at the end of every sync (scripts/sync-galleryinfo.cjs) and writes the result onto each
 * exhibition as `medium` + `mediumSource`, so the site never has to guess:
 *   1. admin    – set by hand in the admin panel; never overwritten.
 *   2. text     – keywords in the title / type / artist line (src/data/mediumRules.json).
 *   3. statement – keywords in the exhibition's own page (darz show page, galleryinfo event page).
 *   4. vision   – the poster read by a vision model: Gemini (GEMINI_API_KEY), Claude as fallback (ANTHROPIC_API_KEY).
 *   5. unknown  – «نامشخص». Never a made-up default.
 *
 * Results are carried over between syncs by eventId (or gallery + title), statements and vision
 * answers are fetched once per exhibition/poster, and vision calls are capped per run.
 */

const fs = require('fs');
const path = require('path');
const https = require('https');
const crypto = require('crypto');

const RULES = require('../src/data/mediumRules.json');
const UNKNOWN = RULES.unknown;
const VALID_MEDIUMS = [...new Set(RULES.rules.map((r) => r.medium).concat(RULES.combos.map((c) => c.label)))];
const COMPILED = RULES.rules.map((r) => ({ medium: r.medium, res: r.patterns.map((p) => new RegExp(p, 'i')) }));

const STATEMENT_MAX = 2000;
const VISION_MAX_PER_RUN = Number(process.env.MEDIUM_VISION_MAX_PER_RUN || 100);
// Bump when the vision call changes: posters whose earlier answer was empty/«نامشخص» are asked again once.
const VISION_VERSION = 3;

function normalizeText(s) {
  return String(s || '')
    .replace(/[ي]/g, 'ی')
    .replace(/[ك]/g, 'ک')
    .replace(/[‌‏‎]/g, ' ')
    .replace(/[ً-ٰٟ]/g, '')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/**
 * Media mentioned in one text with how many different clues point to each («نقاشی» + «رنگ روغن» = 2).
 * «نقاشی‌خط» is removed before plain «نقاشی» is looked for.
 */
function mediaHits(text) {
  let t = ` ${normalizeText(text)} `;
  const found = [];
  for (const rule of COMPILED) {
    const hits = rule.res.filter((re) => re.test(t)).length;
    if (hits) {
      found.push([rule.medium, hits]);
      if (rule.medium === 'نقاشی‌خط') t = t.replace(/نقاشی ?خط/g, ' ');
    }
  }
  return found;
}
const mediaIn = (text) => mediaHits(text).map(([m]) => m);

/**
 * Decide from weighted texts: [{ text, weight }]. Returns null when the evidence is too thin.
 * A medium needs a score of at least `minScore`; two media close together become a combo label
 * when one exists (e.g. «نقاشی و مجسمه»), otherwise the evidence is ambiguous and we return null.
 */
function decide(weightedTexts, minScore = 2) {
  const score = new Map();
  for (const { text, weight, countClues } of weightedTexts) {
    for (const [m, hits] of mediaHits(text)) score.set(m, (score.get(m) || 0) + weight * (countClues ? hits : 1));
  }
  const ranked = [...score.entries()].filter(([, s]) => s >= minScore).sort((a, b) => b[1] - a[1]);
  if (!ranked.length) return null;
  if (ranked.length === 1) return ranked[0][0];
  const [first, second] = ranked;
  const combo = RULES.combos.find((c) => c.media.includes(first[0]) && c.media.includes(second[0]));
  if (second[1] >= first[1] * 0.6) return combo ? combo.label : null;
  return first[0];
}

// The artist line is only read when it is a description («نمایشگاه گروهی نقاشی»), not a list of
// names: names contain medium words by accident (فرشید, فرشته → «فرش»).
const DESCRIPTIVE_ARTIST = /نمایشگاه|گروهی|آثار|exhibition/i;

function classifyFromFields(ex) {
  return decide(
    [
      { text: ex.title, weight: 3 },
      { text: ex.titleEn, weight: 3 },
      { text: ex.type, weight: 2 },
      { text: ex.sourceTags, weight: 3 },
      { text: DESCRIPTIVE_ARTIST.test(ex.artist || '') ? ex.artist : '', weight: 2 }
    ],
    2
  );
}

function classifyFromStatement(statement) {
  if (!statement) return null;
  // Statements talk around the work; ask for two mentions (or one strong technique phrase twice).
  return decide([{ text: statement, weight: 1, countClues: true }], 2);
}

// ---------------------------------------------------------------------------------------------
// Statement pages

function htmlToText(html) {
  const og = (html.match(/<meta[^>]+(?:property|name)=["'](?:og:)?description["'][^>]+content=["']([^"']+)/i) || [])[1] || '';
  const body = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<(nav|header|footer)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&zwnj;/gi, '‌')
    .replace(/&[a-z#0-9]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return `${og} ${body}`.slice(0, STATEMENT_MAX * 3);
}

/** Only the part of a page that is about the show: drop menus/footers by keeping the densest middle. */
function pickStatement(text) {
  const t = String(text || '').trim();
  if (t.length <= STATEMENT_MAX) return t;
  const start = Math.max(0, Math.floor((t.length - STATEMENT_MAX) / 3));
  return t.slice(start, start + STATEMENT_MAX);
}

// ---------------------------------------------------------------------------------------------
// Vision

function httpsJson(url, { method = 'POST', headers = {}, body, timeout = 30000 } = {}) {
  return new Promise((resolve) => {
    const req = https.request(url, { method, headers, timeout }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, json: JSON.parse(data) });
        } catch {
          resolve({ status: res.statusCode, json: null });
        }
      });
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve({ status: 0, json: null }));
    if (body) req.write(body);
    req.end();
  });
}

function visionPrompt(ex) {
  return `این پوستر یک نمایشگاه هنری در تهران است${ex.title ? ` با عنوان «${ex.title}»` : ''}${ex.artist ? ` از «${ex.artist}»` : ''}.
از روی خود اثر روی پوستر و نوشته‌های پوستر (تکنیک، متریال، توضیح انگلیسی) مدیوم اصلی نمایشگاه را مشخص کن.
فقط یکی از این‌ها را بنویس، بدون هیچ توضیح:
${VALID_MEDIUMS.map((m) => `- ${m}`).join('\n')}
- ${UNKNOWN}
اگر مطمئن نیستی یا پوستر فقط متن است و تکنیک را نمی‌گوید، بنویس «${UNKNOWN}». حدس نزن.`;
}

function cleanVisionAnswer(text) {
  const t = String(text || '').trim().replace(/^[-–•\s«"]+|[»".\s]+$/g, '');
  if (VALID_MEDIUMS.includes(t)) return t;
  const hit = VALID_MEDIUMS.find((m) => t.includes(m));
  return hit || null; // «نامشخص» or anything else → no answer
}

async function askAnthropic(image, ex, apiKey) {
  const model = process.env.ANTHROPIC_VISION_MODEL || 'claude-haiku-5-5';
  const body = JSON.stringify({
    model,
    max_tokens: 1024,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: image.mimeType, data: image.base64 } },
          { type: 'text', text: visionPrompt(ex) }
        ]
      }
    ]
  });
  const res = await httpsJson('https://api.anthropic.com/v1/messages', {
    headers: {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'content-length': Buffer.byteLength(body)
    },
    body
  });
  if (res.status !== 200) return { ok: false, error: `anthropic ${res.status} ${String(res.json?.error?.message || '').slice(0, 120)}`.trim() };
  const text = (res.json?.content || []).filter((c) => c.type === 'text').map((c) => c.text || '').join(' ');
  if (!text.trim()) return { ok: false, error: `anthropic 200 empty answer (${res.json?.stop_reason || 'no stop_reason'})` };
  return { ok: true, medium: cleanVisionAnswer(text) };
}

// Google retires Gemini models (2.5-flash now answers 404): try the next one on 404 and remember the one that works.
const GEMINI_MODELS = process.env.GEMINI_VISION_MODEL ? [process.env.GEMINI_VISION_MODEL] : ['gemini-3.5-flash', 'gemini-flash-latest'];
let geminiModelIdx = 0;

async function askGemini(image, ex, apiKey) {
  let res;
  while (true) {
    const model = GEMINI_MODELS[geminiModelIdx];
    const body = JSON.stringify({
      contents: [{ parts: [{ text: visionPrompt(ex) }, { inline_data: { mime_type: image.mimeType, data: image.base64 } }] }],
      // hidden "thinking" tokens count toward maxOutputTokens: a tiny limit gave empty answers
      generationConfig: { temperature: 0, maxOutputTokens: 1024, ...(/2\.5/.test(model) ? { thinkingConfig: { thinkingBudget: 0 } } : {}) }
    });
    res = await httpsJson(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
      { headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }, body }
    );
    if (res.status === 404 && geminiModelIdx < GEMINI_MODELS.length - 1) {
      geminiModelIdx++;
      continue;
    }
    break;
  }
  if (res.status !== 200) return { ok: false, error: `gemini ${res.status} ${String(res.json?.error?.message || '').slice(0, 120)}`.trim() };
  const text = res.json?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join(' ');
  if (!String(text || '').trim()) return { ok: false, error: `gemini 200 empty answer (${res.json?.candidates?.[0]?.finishReason || res.json?.promptFeedback?.blockReason || 'no candidate'})` };
  return { ok: true, medium: cleanVisionAnswer(text) };
}

/**
 * Gemini first (Pedram's choice); Claude only as a fallback when Gemini errors or has no key.
 * A provider that errors is skipped for the rest of the run.
 */
function visionProvider() {
  const providers = [];
  if (process.env.GEMINI_API_KEY) providers.push({ name: 'gemini', ask: (img, ex) => askGemini(img, ex, process.env.GEMINI_API_KEY) });
  if (process.env.ANTHROPIC_API_KEY) providers.push({ name: 'anthropic', ask: (img, ex) => askAnthropic(img, ex, process.env.ANTHROPIC_API_KEY) });
  if (!providers.length) return null;
  const failing = new Set();
  const used = new Set();
  const failures = [];
  return {
    failures,
    get name() {
      return [...used].join('+') || providers.map((p) => p.name).join('>');
    },
    async ask(img, ex) {
      let lastError = 'no provider';
      for (const p of providers) {
        if (failing.has(p.name)) continue;
        const ans = await p.ask(img, ex);
        if (ans.ok) {
          used.add(p.name);
          return ans;
        }
        lastError = ans.error;
        // 4xx other than rate limits = bad key/model: stop using this provider this run
        failures.push(ans.error);
        if (!/ 429| empty answer/.test(ans.error)) failing.add(p.name);
      }
      return { ok: false, error: lastError };
    }
  };
}

// ---------------------------------------------------------------------------------------------
// Carry-over between syncs

const keyFor = (ex, galleryId) => {
  if (ex && typeof ex.eventId === 'number') return `id:${ex.eventId}`;
  return `t:${galleryId ?? ex?.galleryId ?? ''}:${normalizeText(ex?.title).replace(/\s+/g, '')}`;
};

// Written onto exhibitions (sent to every visitor, so keep it small)
const CARRIED = ['medium', 'mediumEn', 'mediumSource'];
// Kept only in DATA_DIR/medium-cache.json: page text and which poster vision already saw
const CACHED = ['statement', 'mediumVisionPoster', 'visionMedium', 'visionVersion', 'checkedAt'];

/** Snapshot medium data from the dataset as it was before this sync rebuilt the exhibition objects. */
function snapshotPrevious(galleries, extraExhibitions = []) {
  const map = new Map();
  const put = (ex, gid) => {
    if (!ex || !ex.medium) return;
    const data = {};
    for (const k of CARRIED) if (ex[k] !== undefined) data[k] = ex[k];
    // Older admin edits have a medium but no source; the admin form was the only writer of `medium`.
    if (data.medium && !data.mediumSource) data.mediumSource = 'admin';
    for (const key of [keyFor(ex, gid), `t:${gid ?? ex.galleryId ?? ''}:${normalizeText(ex.title).replace(/\s+/g, '')}`]) {
      const prev = map.get(key);
      if (!prev || (data.mediumSource === 'admin' && prev.mediumSource !== 'admin')) map.set(key, data);
    }
  };
  for (const g of galleries || []) {
    for (const ex of g.exhibitions || []) put(ex, g.id);
    put(g.activeExhibition, g.id);
  }
  for (const ex of extraExhibitions || []) put(ex, ex.galleryId);
  return map;
}

// ---------------------------------------------------------------------------------------------
// Main entry

/**
 * @param {object[]} exhibitions  all current exhibitions (objects are shared with galleries[].exhibitions)
 * @param {object[]} galleries
 * @param {object} deps { previous: Map, fetchStatementHtml(url) => Promise<string|null>, loadPoster(url) => Promise<{base64,mimeType}|null>, log }
 */
async function classifyMediums(exhibitions, galleries, deps = {}) {
  const log = deps.log || console;
  const previous = deps.previous || new Map();
  const cache = deps.cache || {};
  const nextCache = {};
  const provider = visionProvider();
  const stats = { admin: 0, text: 0, statement: 0, vision: 0, unknown: 0, visionCalls: 0, visionErrors: 0, visionUnknown: 0, posterMissing: 0, statementsFetched: 0 };

  // Same exhibition can appear as several objects (allExhibitions, gallery.exhibitions, activeExhibition)
  const all = [];
  const seen = new Set();
  const add = (ex, gid) => {
    if (!ex || seen.has(ex)) return;
    seen.add(ex);
    all.push({ ex, gid: gid ?? ex.galleryId });
  };
  for (const ex of exhibitions || []) add(ex, ex.galleryId);
  for (const g of galleries || []) {
    for (const ex of g.exhibitions || []) add(ex, g.id);
    add(g.activeExhibition, g.id);
  }

  // Resolve once per logical exhibition, then copy onto every object that represents it.
  const groups = new Map();
  for (const item of all) {
    const k = keyFor(item.ex, item.gid);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(item);
  }

  let visionBudget = provider ? VISION_MAX_PER_RUN : 0;

  for (const [k, items] of groups) {
    const ex = items[0].ex;
    if (ex.isExpired) continue;
    const prev =
      previous.get(k) ||
      previous.get(`t:${items[0].gid ?? ''}:${normalizeText(ex.title).replace(/\s+/g, '')}`) ||
      {};
    const cached = cache[k] || {};
    const result = {};
    const staleNoAnswer = cached.visionVersion !== VISION_VERSION && !cached.visionMedium;
    const memo = {
      statement: cached.statement,
      mediumVisionPoster: staleNoAnswer ? undefined : cached.mediumVisionPoster,
      visionMedium: staleNoAnswer ? undefined : cached.visionMedium,
      visionVersion: VISION_VERSION
    };

    const current = ex.mediumSource === 'admin' && ex.medium ? ex : prev.mediumSource === 'admin' ? prev : null;
    if (current) {
      Object.assign(result, { medium: current.medium, mediumEn: current.mediumEn, mediumSource: 'admin' });
      stats.admin++;
    } else {
      let medium = classifyFromFields(ex);
      let source = medium ? 'text' : null;

      if (!medium && memo.statement === undefined && ex.url && deps.fetchStatementHtml) {
        try {
          const html = await deps.fetchStatementHtml(ex.url);
          if (html) {
            memo.statement = pickStatement(htmlToText(html));
            stats.statementsFetched++;
          }
        } catch {}
      }
      if (!medium && memo.statement) {
        medium = classifyFromStatement(memo.statement);
        if (medium) source = 'statement';
      }

      const poster = ex.poster || ex.posterSmall;
      if (!medium && memo.mediumVisionPoster === poster && memo.visionMedium) {
        medium = memo.visionMedium;
        source = 'vision';
      }
      if (!medium && poster && visionBudget > 0 && memo.mediumVisionPoster !== poster && deps.loadPoster) {
        visionBudget--;
        stats.visionCalls++;
        try {
          const image = await deps.loadPoster(poster);
          if (!image) stats.posterMissing++;
          if (image) {
            const ans = await provider.ask(image, ex);
            if (ans.ok) {
              memo.mediumVisionPoster = poster; // asked once per poster, even when the answer is «نامشخص»
              memo.visionMedium = ans.medium || null;
              if (ans.medium) {
                medium = ans.medium;
                source = 'vision';
              } else {
                stats.visionUnknown++;
              }
            } else {
              stats.visionErrors++;
              log.warn(`[Medium] Vision call failed for ${ex.eventId}: ${ans.error}`);
            }
          }
        } catch (err) {
          stats.visionErrors++;
          log.warn(`[Medium] Vision error for ${ex.eventId}: ${err.message}`);
        }
      }

      result.medium = medium || UNKNOWN;
      result.mediumSource = source || 'unknown';
      stats[result.mediumSource]++;
    }
    nextCache[k] = { ...memo, checkedAt: new Date().toISOString() };

    for (const { ex: target } of items) {
      for (const key of CARRIED) {
        if (result[key] === undefined) delete target[key];
        else target[key] = result[key];
      }
    }
  }

  if (provider && provider.failures.length) log.warn(`[Medium] Vision provider failures: ${[...new Set(provider.failures)].join(' | ')}`);
  log.log(
    `[Medium] admin ${stats.admin} · text ${stats.text} · statement ${stats.statement} · vision ${stats.vision} · unknown ${stats.unknown}` +
      ` (statements fetched ${stats.statementsFetched}, vision ${provider ? `${provider.name}: ${stats.visionCalls} calls, ${stats.visionErrors} errors, ${stats.visionUnknown} unknown answers, ${stats.posterMissing} posters unreadable` : 'off: no API key'})`
  );
  stats.vision_provider = provider ? provider.name : null; // never the key itself
  stats.vision_failures = provider ? [...new Set(provider.failures)].slice(0, 3) : [];
  return { stats, cache: nextCache };
}

/** Poster bytes: local cache file first (same cache as /api/image-proxy), then the network. */
function makePosterLoader({ cachePathFor, publicDir, fetchBuffer }) {
  return async (url) => {
    try {
      let buf = null;
      if (url.startsWith('/assets/')) {
        const local = path.join(publicDir, url.replace(/^\//, ''));
        if (fs.existsSync(local)) buf = fs.readFileSync(local);
      }
      if (!buf && cachePathFor) {
        const cached = cachePathFor(url);
        if (cached && fs.existsSync(cached)) buf = fs.readFileSync(cached);
      }
      if (!buf && fetchBuffer && /^https?:\/\//.test(url)) buf = await fetchBuffer(url);
      if (!buf || buf.length < 1000) return null;
      const head = buf.subarray(0, 12).toString('hex');
      const mimeType = head.startsWith('89504e47') ? 'image/png' : head.includes('57454250') ? 'image/webp' : head.startsWith('47494638') ? 'image/gif' : 'image/jpeg';
      return { base64: buf.toString('base64'), mimeType };
    } catch {
      return null;
    }
  };
}

module.exports = {
  UNKNOWN,
  VALID_MEDIUMS,
  normalizeText,
  mediaIn,
  classifyFromFields,
  classifyFromStatement,
  classifyMediums,
  snapshotPrevious,
  makePosterLoader,
  htmlToText,
  _hash: (s) => crypto.createHash('sha1').update(String(s)).digest('hex')
};
