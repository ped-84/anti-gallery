const O = 'https://galleryinfo.ir';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';
const jar = new Map();
const t = () => AbortSignal.timeout(45000);
const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
async function get(path) {
  let url = O + path;
  for (let i = 0; i < 5; i++) {
    const r = await fetch(url, { redirect: 'manual', headers: { 'User-Agent': UA, ...(jar.size ? { Cookie: cookie() } : {}) }, signal: t() });
    for (const c of r.headers.getSetCookie()) { const [kv] = c.split(';'); const i2 = kv.indexOf('='); jar.set(kv.slice(0, i2), kv.slice(i2 + 1)); }
    const text = await r.text();
    console.log('GET', url.replace(O, ''), r.status, 'cookies:', [...jar.keys()].join(',') || 'none', 'len', text.length, 'location', r.headers.get('location'));
    const loc = r.headers.get('location');
    if (!loc) return text;
    url = new URL(loc, url).href;
  }
}
async function post(label, drop = []) {
  const h = { 'User-Agent': UA, Referer: O + '/Events/fa', Origin: O, 'Content-Type': 'application/json; charset=utf-8', 'X-Requested-With': 'XMLHttpRequest', ...(jar.size ? { Cookie: cookie() } : {}) };
  for (const d of drop) delete h[d];
  const r = await fetch(O + '/API/GetMoreEvents', { method: 'POST', redirect: 'manual', headers: h, body: JSON.stringify({ count: 18, skip: 0, city: 0, media: 0, year: 0, stat: 'current' }), signal: t() });
  const text = await r.text();
  console.log('POST', label, r.status, 'len', text.length, JSON.stringify(text.slice(0, 60)));
}
const step = async (f) => { try { return await f(); } catch (e) { console.log('ERR', e.message, e.cause?.code || ''); } };
const html = await step(() => get('/Events/fa'));
for (const m of (html || '').matchAll(/(?:var\s+(?:city|media|year|stat|langs|memberid)\b[^;\n]*|\/API\/\w+|document\.cookie[^;\n]*)/g)) console.log('inline', m[0].slice(0, 120));
await step(() => post('all headers'));
await step(() => post('no Origin', ['Origin']));
await step(() => post('no X-Requested-With', ['X-Requested-With']));
await step(() => post('no Referer', ['Referer']));
await step(() => post('no Cookie', ['Cookie']));
