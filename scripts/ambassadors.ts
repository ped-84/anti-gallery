/**
 * Ambassador programme (پلن جذب آذر ۱۴۰۵).
 *
 * - Each ambassador gets a personal link with ?ref=<code>.
 * - The browser keeps the first ref it saw and a random visitor id (localStorage),
 *   and reports a conversion once, when that visitor picks a curated tour or builds a route.
 * - Counting happens here on our own server (data/ambassadors.json), never in Analytics.
 * - Rules (Pedram, 16 Azar 1405): 10,000 toman per real user, max 1,000,000 per ambassador,
 *   200,000 bonus for #1, everything inside a hard 5,000,000 total. When the total is reached,
 *   counting stops for every link.
 * - A Telegram bot (long polling, no webhook) handles sign-up, personal stats, the leaderboard,
 *   and admin reports. Token: AMBASSADOR_BOT_TOKEN in /opt/artgasht/.env. Primary server only.
 * - Admin claim: on every start the server logs a one-time claim code
 *   (`docker logs artgasht-app 2>&1 | grep "ambassador admin claim"`); send `/admin <code>` to the bot.
 *
 * Privacy: no names of visitors, no raw IPs. IPs are only kept as a salted hash, to flag
 * many conversions from one network in a short time.
 */
import fs from 'fs';
import path from 'path';
import https from 'https';
import crypto from 'crypto';
import type express from 'express';

// ---------- Rules ----------
export const AMB_RULES = {
  perUserToman: 10_000,
  perAmbassadorCapToman: 1_000_000,
  totalCapToman: 5_000_000,
  topBonusToman: 200_000,
  maxAmbassadors: 12,
  refWindowDays: 7,
  maxPerIpPerHour: 3
};
const MAX_COUNTED_TOTAL = Math.floor((AMB_RULES.totalCapToman - AMB_RULES.topBonusToman) / AMB_RULES.perUserToman); // 480
const MAX_COUNTED_PER_AMB = Math.floor(AMB_RULES.perAmbassadorCapToman / AMB_RULES.perUserToman); // 100

const SITE = 'https://artgasht.com';
const TEHRAN_OFFSET_MIN = 210;

// ---------- Types ----------
interface Ambassador {
  code: string;
  tgId: number;
  name: string;
  username?: string;
  createdAt: string;
  active: boolean;
  visits: number;
  counted: number;
  flagged: number;
  lastCountedAt?: string;
}
interface Conversion {
  code: string;
  at: string;
  status: 'counted' | 'flagged' | 'over_cap';
  ipHash: string;
}
interface AmbStore {
  version: 1;
  inviteCode: string;
  ipSalt: string;
  adminIds: number[];
  ambassadors: Ambassador[];
  visitors: Record<string, Conversion>; // visitor id -> conversion
  visitSeen: Record<string, string>; // `${code}:${vid}` -> iso
  totalCapReachedAt?: string;
  lastDailyReport?: string; // Tehran date YYYY-MM-DD
  lastDailyReportSig?: string; // report body without the date; unchanged body = no message
}

// ---------- Helpers ----------
const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
export function faNum(n: number | string): string {
  const s = typeof n === 'number' ? n.toLocaleString('en-US') : n;
  return s.replace(/\d/g, (d) => FA_DIGITS[Number(d)]).replace(/,/g, '٬');
}
const randCode = (len: number) => {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = crypto.randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i++) out += alphabet[bytes[i] % alphabet.length];
  return out;
};
function tehranDate(d = new Date()): string {
  return new Date(d.getTime() + TEHRAN_OFFSET_MIN * 60_000).toISOString().slice(0, 10);
}
function tehranHour(d = new Date()): number {
  return new Date(d.getTime() + TEHRAN_OFFSET_MIN * 60_000).getUTCHours();
}
export function payoutFor(a: Ambassador): number {
  return Math.min(a.counted * AMB_RULES.perUserToman, AMB_RULES.perAmbassadorCapToman);
}
function ranking(store: AmbStore): Ambassador[] {
  return [...store.ambassadors]
    .filter((a) => a.active)
    .sort((x, y) => y.counted - x.counted || (x.lastCountedAt || '').localeCompare(y.lastCountedAt || ''));
}
function totalCounted(store: AmbStore): number {
  return store.ambassadors.reduce((s, a) => s + a.counted, 0);
}
export function personalLink(code: string): string {
  return `${SITE}/?tour=karimkhan&mode=walk&ref=${code}&utm_source=amb_${code}&utm_medium=ambassador&utm_campaign=intro`;
}

// ---------- Store ----------
let storePath = '';
let store: AmbStore;

function writeAtomic(file: string, data: unknown) {
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmp, file);
}
function save() {
  try {
    writeAtomic(storePath, store);
  } catch (e) {
    console.error('[Ambassador] save failed:', (e as Error).message);
  }
}
function load(dataDir: string) {
  storePath = path.join(dataDir, 'ambassadors.json');
  try {
    if (fs.existsSync(storePath)) {
      const parsed = JSON.parse(fs.readFileSync(storePath, 'utf-8'));
      if (parsed && parsed.version === 1) {
        store = parsed;
        return;
      }
    }
  } catch (e) {
    // Never overwrite an unreadable file: keep a copy, then start fresh.
    try {
      fs.copyFileSync(storePath, `${storePath}.corrupt.${Date.now()}`);
    } catch {
      /* ignore */
    }
    console.error('[Ambassador] could not read store, starting fresh:', (e as Error).message);
  }
  store = {
    version: 1,
    inviteCode: randCode(10),
    ipSalt: crypto.randomBytes(16).toString('hex'),
    adminIds: [],
    ambassadors: [],
    visitors: {},
    visitSeen: {}
  };
  save();
}

// ---------- Counting (pure enough to test) ----------
const CODE_RE = /^[a-z0-9]{4,12}$/;
const VID_RE = /^[a-zA-Z0-9-]{16,64}$/;

export type ConvertResult = { ok: boolean; status: string };

export function recordConversion(code: string, vid: string, ipHash: string, now = new Date()): ConvertResult {
  if (!CODE_RE.test(code) || !VID_RE.test(vid)) return { ok: false, status: 'invalid' };
  const amb = store.ambassadors.find((a) => a.code === code);
  if (!amb || !amb.active) return { ok: false, status: 'unknown_code' };
  if (store.visitors[vid]) return { ok: true, status: 'already' };

  const iso = now.toISOString();
  let status: Conversion['status'] = 'counted';
  if (store.totalCapReachedAt || totalCounted(store) >= MAX_COUNTED_TOTAL || amb.counted >= MAX_COUNTED_PER_AMB) {
    status = 'over_cap';
  } else {
    const hourAgo = now.getTime() - 3600_000;
    const sameIp = Object.values(store.visitors).filter(
      (c) => c.code === code && c.ipHash === ipHash && c.status === 'counted' && Date.parse(c.at) >= hourAgo
    ).length;
    if (sameIp >= AMB_RULES.maxPerIpPerHour) status = 'flagged';
  }

  store.visitors[vid] = { code, at: iso, status, ipHash };
  if (status === 'counted') {
    amb.counted += 1;
    amb.lastCountedAt = iso;
  } else if (status === 'flagged') {
    amb.flagged += 1;
  }
  let capJustReached = false;
  if (!store.totalCapReachedAt && totalCounted(store) >= MAX_COUNTED_TOTAL) {
    store.totalCapReachedAt = iso;
    capJustReached = true;
  }
  save();
  if (capJustReached) void announceCapReached();
  return { ok: true, status };
}

export function recordVisit(code: string, vid: string): void {
  if (!CODE_RE.test(code) || !VID_RE.test(vid)) return;
  const amb = store.ambassadors.find((a) => a.code === code);
  if (!amb) return;
  const key = `${code}:${vid}`;
  if (store.visitSeen[key]) return;
  store.visitSeen[key] = new Date().toISOString();
  amb.visits += 1;
  save();
}

function clientIp(req: express.Request): string {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || req.socket.remoteAddress || '';
}
function hashIp(ip: string): string {
  return crypto.createHash('sha256').update(store.ipSalt + ip).digest('hex').slice(0, 16);
}

// ---------- Telegram ----------
let botToken = '';
let botUsername = '';
let botState: 'off' | 'starting' | 'running' | 'error' = 'off';
const adminClaimCode = randCode(8);

function tg(method: string, body: Record<string, unknown>, timeoutMs = 35_000): Promise<any> {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(body);
    const req = https.request(
      {
        hostname: 'api.telegram.org',
        path: `/bot${botToken}/${method}`,
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) },
        timeout: timeoutMs
      },
      (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => {
          try {
            resolve(JSON.parse(data));
          } catch {
            reject(new Error(`bad response ${res.statusCode}`));
          }
        });
      }
    );
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

const KEYBOARD = {
  keyboard: [[{ text: 'لینک من' }, { text: 'آمار من' }], [{ text: 'جدول رتبه' }, { text: 'قوانین' }]],
  resize_keyboard: true
};

let testOutbox: { chatId: number; text: string }[] | null = null;

async function send(chatId: number, text: string, withKeyboard = true) {
  if (testOutbox) {
    testOutbox.push({ chatId, text });
    return;
  }
  try {
    await tg('sendMessage', {
      chat_id: chatId,
      text,
      disable_web_page_preview: true,
      ...(withKeyboard ? { reply_markup: KEYBOARD } : {})
    });
  } catch (e) {
    console.error('[Ambassador] sendMessage failed:', (e as Error).message);
  }
}

function rulesText(): string {
  return [
    'قوانین سفیران آرت‌گشت',
    `• به ازای هر کاربر واقعی که با لینک شما گشت آماده را انتخاب کند یا مسیر بسازد: ${faNum(AMB_RULES.perUserToman)} تومان.`,
    `• سقف هر نفر: ${faNum(AMB_RULES.perAmbassadorCapToman)} تومان. نفر اول جدول ${faNum(AMB_RULES.topBonusToman)} تومان جایزه هم می‌گیرد.`,
    `• کل بودجه ${faNum(AMB_RULES.totalCapToman)} تومان است؛ وقتی تمام شود، شمارش همهٔ لینک‌ها متوقف می‌شود.`,
    '• هر گوشی یا مرورگر فقط یک بار شمرده می‌شود. باز کردن لینک به‌تنهایی شمرده نمی‌شود.',
    '• تعداد زیاد از یک شبکه در زمان کوتاه جدا علامت می‌خورد و پیش از پرداخت بررسی می‌شود.',
    '• در جدول رتبه فقط نام کوچک شما دیده می‌شود.',
    '• پرداخت بعد از پایان کمپین، حداکثر تا پایان ۲۵ آذر ۱۴۰۵، با هماهنگی مستقیم آرت‌گشت انجام می‌شود. اطلاعات بانکی را در این ربات نفرستید.'
  ].join('\n');
}

function statsText(a: Ambassador): string {
  const rank = ranking(store).findIndex((x) => x.code === a.code) + 1;
  const lines = [
    'آمار شما',
    `بازدید از لینک شما: ${faNum(a.visits)}`,
    `کاربر واقعی شمرده‌شده: ${faNum(a.counted)}`,
    `مبلغ تا الان: ${faNum(payoutFor(a))} تومان`,
    `رتبه: ${rank > 0 ? faNum(rank) : '-'} از ${faNum(ranking(store).length)}`
  ];
  if (a.flagged) lines.push(`در انتظار بررسی: ${faNum(a.flagged)}`);
  if (a.counted >= MAX_COUNTED_PER_AMB) lines.push('به سقف هر نفر رسیده‌اید. ممنون!');
  if (store.totalCapReachedAt) lines.push('بودجهٔ کل تمام شده و شمارش متوقف است.');
  return lines.join('\n');
}

function leaderboardText(): string {
  const list = ranking(store).slice(0, 15);
  if (!list.length) return 'هنوز سفیری ثبت نشده.';
  const left = Math.max(0, MAX_COUNTED_TOTAL - totalCounted(store));
  return [
    'جدول رتبهٔ سفیران',
    ...list.map((a, i) => `${faNum(i + 1)}. ${a.name.split(' ')[0]}\u200F: ${faNum(a.counted)} کاربر`),
    '',
    store.totalCapReachedAt ? 'بودجه تمام شده و شمارش متوقف است.' : `ظرفیت باقی‌مانده: ${faNum(left)} کاربر`
  ].join('\n');
}

export function adminReportText(): string {
  const r = ranking(store);
  const all = store.ambassadors;
  const top = r.find((a) => a.counted > 0);
  const total = all.filter((a) => a.active).reduce((s, a) => s + payoutFor(a), 0) + (top ? AMB_RULES.topBonusToman : 0);
  const lines = [
    `گزارش سفیران (${tehranDate()})`,
    `سفیران: ${faNum(all.length)} از ${faNum(AMB_RULES.maxAmbassadors)}`,
    `کاربر شمرده‌شده: ${faNum(totalCounted(store))} از ${faNum(MAX_COUNTED_TOTAL)}`,
    `در انتظار بررسی: ${faNum(all.reduce((s, a) => s + a.flagged, 0))}`,
    ''
  ];
  for (const a of all) {
    const bonus = top && top.code === a.code ? AMB_RULES.topBonusToman : 0;
    lines.push(
      `\u200F• ${a.active ? '' : '(غیرفعال) '}${a.name}${a.username ? ' @' + a.username : ''} [${a.code}]: بازدید ${faNum(a.visits)}، شمرده ${faNum(a.counted)}، بررسی ${faNum(a.flagged)}، مبلغ ${faNum(payoutFor(a) + bonus)}`
    );
  }
  lines.push('', `جمع قابل پرداخت به سفیران فعال (با جایزهٔ نفر اول): ${faNum(total)} تومان`);
  if (store.totalCapReachedAt) lines.push(`سقف کل رسید: ${store.totalCapReachedAt}`);
  return lines.join('\n');
}

async function announceCapReached() {
  for (const a of store.ambassadors) {
    await send(a.tgId, 'بودجهٔ کل سفیران تمام شد و از الان شمارش همهٔ لینک‌ها متوقف است. ممنون از همراهی‌تان! نتیجهٔ نهایی و پرداخت را به‌زودی هماهنگ می‌کنیم.');
  }
  for (const id of store.adminIds) await send(id, 'سقف ۵ میلیونی سفیران رسید و شمارش متوقف شد.\n\n' + adminReportText());
}

function displayName(from: any): string {
  const n = [from?.first_name, from?.last_name].filter(Boolean).join(' ').trim();
  return (n || from?.username || 'سفیر').slice(0, 40);
}

async function handleMessage(msg: any) {
  const chatId: number = msg?.chat?.id;
  const from = msg?.from;
  if (!chatId || !from || msg.chat.type !== 'private') return;
  const text: string = String(msg.text || '').trim();
  const [cmdRaw, ...args] = text.split(/\s+/);
  const cmd = cmdRaw.replace(/@.*$/, '').toLowerCase();
  const isAdmin = store.adminIds.includes(from.id);
  const me = store.ambassadors.find((a) => a.tgId === from.id);

  // ----- admin -----
  if (cmd === '/admin') {
    if (args[0] && args[0] === adminClaimCode) {
      if (!store.adminIds.includes(from.id)) store.adminIds.push(from.id);
      save();
      return send(chatId, `مدیر ثبت شد.\nلینک دعوت سفیران:\nhttps://t.me/${botUsername}?start=${store.inviteCode}\n\nدستورها: /report گزارش سفیران، /reports گزارش‌های مشکل، /invite لینک دعوت، /off کد و /on کد برای غیرفعال یا فعال کردن یک سفیر.`, false);
    }
    return send(chatId, 'کد نادرست است.', false);
  }
  if (isAdmin && cmd === '/report') return send(chatId, adminReportText(), false);
  if (isAdmin && cmd === '/reports') {
    try {
      const lines = fs.readFileSync(path.join(path.dirname(storePath), 'reports.jsonl'), 'utf-8').trim().split('\n').slice(-10).reverse();
      const items = lines.map((l) => JSON.parse(l)).map((r: any) => `• ${r.at.slice(5, 16).replace('T', ' ')} [${r.kind}] ${r.text || '-'}`);
      return send(chatId, items.length ? 'آخرین گزارش‌های مشکل:\n' + items.join('\n') : 'هنوز گزارشی نیامده.', false);
    } catch {
      return send(chatId, 'هنوز گزارشی نیامده.', false);
    }
  }
  if (isAdmin && cmd === '/invite') return send(chatId, `https://t.me/${botUsername}?start=${store.inviteCode}`, false);
  if (isAdmin && (cmd === '/off' || cmd === '/on')) {
    const a = store.ambassadors.find((x) => x.code === (args[0] || '').toLowerCase());
    if (!a) return send(chatId, 'این کد پیدا نشد.', false);
    a.active = cmd === '/on';
    save();
    return send(chatId, `سفیر ${a.name}\u200F ${a.active ? 'فعال' : 'غیرفعال'} شد.`, false);
  }

  // ----- sign-up -----
  if (cmd === '/start') {
    if (me) return send(chatId, `خوش برگشتید!\nلینک اختصاصی شما:\n${personalLink(me.code)}\n\n${statsText(me)}`);
    if (args[0] !== store.inviteCode) {
      return send(chatId, 'ثبت‌نام سفیران آرت‌گشت فقط با لینک دعوت انجام می‌شود. اگر لینک دعوت را از انجمن یا آرت‌گشت گرفته‌اید، از همان لینک وارد شوید.', false);
    }
    if (store.ambassadors.length >= AMB_RULES.maxAmbassadors) {
      return send(chatId, 'ظرفیت سفیران این دوره تکمیل شده است. ممنون از علاقه‌تان!', false);
    }
    let code = randCode(6);
    while (store.ambassadors.some((a) => a.code === code)) code = randCode(6);
    const amb: Ambassador = {
      code,
      tgId: from.id,
      name: displayName(from),
      username: from.username,
      createdAt: new Date().toISOString(),
      active: true,
      visits: 0,
      counted: 0,
      flagged: 0
    };
    store.ambassadors.push(amb);
    save();
    for (const id of store.adminIds) await send(id, `سفیر جدید: ${amb.name}${amb.username ? ' @' + amb.username : ''} [${code}]`, false);
    return send(
      chatId,
      `به سفیران آرت‌گشت خوش آمدید! 🎉\nنام شما در جدول: ${amb.name.split(' ')[0]}\n\nلینک اختصاصی شما (همین را برای دوستان و گروه‌ها بفرستید):\n${personalLink(code)}\n\n${rulesText()}`
    );
  }

  if (!me) {
    return send(chatId, 'برای ثبت‌نام از لینک دعوت سفیران استفاده کنید.', false);
  }
  if (cmd === '/link' || text === 'لینک من') return send(chatId, personalLink(me.code));
  if (cmd === '/me' || text === 'آمار من') return send(chatId, statsText(me));
  if (cmd === '/top' || text === 'جدول رتبه') return send(chatId, leaderboardText());
  if (cmd === '/rules' || cmd === '/help' || text === 'قوانین') return send(chatId, rulesText());
  return send(chatId, 'از دکمه‌های پایین استفاده کنید: لینک من، آمار من، جدول رتبه، قوانین.');
}

async function pollLoop() {
  let offset = 0;
  let backoff = 2000;
  for (;;) {
    try {
      const res = await tg('getUpdates', { offset, timeout: 25, allowed_updates: ['message'] });
      if (!res?.ok) throw new Error(res?.description || 'getUpdates failed');
      botState = 'running';
      backoff = 2000;
      for (const u of res.result || []) {
        offset = u.update_id + 1;
        try {
          await handleMessage(u.message);
        } catch (e) {
          console.error('[Ambassador] handler error:', (e as Error).message);
        }
      }
    } catch (e) {
      botState = 'error';
      console.error('[Ambassador] poll error:', (e as Error).message);
      await new Promise((r) => setTimeout(r, backoff));
      backoff = Math.min(backoff * 2, 60_000);
    }
  }
}

function startDailyReport() {
  setInterval(() => {
    const today = tehranDate();
    if (tehranHour() >= 22 && store.lastDailyReport !== today && store.adminIds.length) {
      store.lastDailyReport = today;
      // Send only when something changed since the last sent report (Pedram, 23 Azar 1405):
      // an unchanged daily report is noise. /report still answers on demand.
      const text = adminReportText();
      const sig = text.split('\n').slice(1).join('\n');
      if (sig !== store.lastDailyReportSig) {
        store.lastDailyReportSig = sig;
        for (const id of store.adminIds) void send(id, text, false);
      }
      save();
    }
  }, 60_000);
}

async function startBot() {
  botState = 'starting';
  try {
    const me = await tg('getMe', {}, 15_000);
    if (!me?.ok) throw new Error(me?.description || 'getMe failed');
    botUsername = me.result.username;
    console.log(`[Ambassador] bot @${botUsername} running. ambassador admin claim code: ${adminClaimCode}`);
    startDailyReport();
    void pollLoop();
  } catch (e) {
    botState = 'error';
    console.error('[Ambassador] bot did not start:', (e as Error).message);
    setTimeout(() => void startBot(), 60_000);
  }
}

/** Send a message to every bot admin (used by the problem-report endpoint). */
export async function notifyAdmins(text: string): Promise<void> {
  if (!botToken || botState !== 'running' || !store) return;
  for (const id of store.adminIds) await send(id, text, false);
}

// ---------- Wiring ----------
export function ambassadorStatus() {
  if (!store) return { bot: botState };
  return {
    bot: botState,
    ambassadors: store.ambassadors.length,
    counted: totalCounted(store),
    capReached: Boolean(store.totalCapReachedAt)
  };
}

/** For tests: start with a fresh in-memory store in the given folder. */
export function initAmbassadorStore(dataDir: string) {
  load(dataDir);
}
export function _testAddAmbassador(code: string, name = 'test'): void {
  store.ambassadors.push({ code, tgId: Math.floor(Math.random() * 1e9), name, createdAt: new Date().toISOString(), active: true, visits: 0, counted: 0, flagged: 0 });
}
export function _testCaptureOutbox(): { chatId: number; text: string }[] {
  testOutbox = [];
  botUsername = 'test_bot';
  return testOutbox;
}
export async function _testMessage(fromId: number, text: string, firstName = 'Tester'): Promise<void> {
  await handleMessage({ chat: { id: fromId, type: 'private' }, from: { id: fromId, first_name: firstName }, text });
}
export function _testClaimCode(): string {
  return adminClaimCode;
}
export function _testStore(): AmbStore {
  return store;
}

export function setupAmbassadors(app: express.Express, opts: { dataDir: string; isPrimary: boolean }) {
  load(opts.dataDir);

  const small = (req: express.Request) => ({
    ref: String(req.body?.ref || '').toLowerCase().slice(0, 16),
    vid: String(req.body?.vid || '').slice(0, 64)
  });

  app.post('/api/amb/visit', (req, res) => {
    if (opts.isPrimary) {
      const { ref, vid } = small(req);
      recordVisit(ref, vid);
    }
    res.status(204).end();
  });

  app.post('/api/amb/convert', (req, res) => {
    if (!opts.isPrimary) return res.status(204).end();
    const { ref, vid } = small(req);
    const result = recordConversion(ref, vid, hashIp(clientIp(req)));
    res.status(result.ok ? 200 : 400).json({ status: result.status });
  });

  botToken = (process.env.AMBASSADOR_BOT_TOKEN || '').trim();
  if (opts.isPrimary && botToken) {
    void startBot();
  } else {
    console.log(`[Ambassador] bot off (${opts.isPrimary ? 'no AMBASSADOR_BOT_TOKEN' : 'not primary'})`);
  }
}
