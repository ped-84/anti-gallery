/**
 * نسخه‌ی CommonJS از parseGalleryContactBlob در src/utils/galleryContact.ts برای اسکرپر.
 * بلوک «نشانی» صفحه‌ی گالری‌اینفو را به نشانی، تلفن‌ها، روزهای تعطیل، ساعت کار، وب‌سایت و ایمیل جدا می‌کند.
 * هر تغییری اینجا باید در نسخه‌ی TS هم باشد؛ scripts/test-gallery-contact.ts در CI هر دو را مقایسه می‌کند.
 */
'use strict';

const CLOSED_RE = /روزهای?\s*تعطیل\s*:/;
const HOURS_RE = /ساعات?\s*کار\s*:/;
const PHONE_TOKEN_RE = /^\+?[0-9۰-۹٠-٩][0-9۰-۹٠-٩-]{6,}$/;

function digitCount(s) {
  return (s.match(/[0-9۰-۹٠-٩]/g) || []).length;
}

function looksLikeContactBlob(raw) {
  if (!raw) return false;
  return CLOSED_RE.test(raw) || HOURS_RE.test(raw);
}

function parseGalleryContactBlob(raw) {
  const text = String(raw || '').replace(/\s+/g, ' ').trim();
  const out = { address: text, phones: [], closedDays: '', hours: '', website: '', email: '' };
  if (!looksLikeContactBlob(text)) return out;

  const firstMarker = Math.min(
    ...[CLOSED_RE, HOURS_RE, /https?:\/\//, /\bwww\./i, /mailto:/i, /[\w.+-]+@[\w-]+\.[\w.-]+/].map((re) => {
      const m = re.exec(text);
      return m ? m.index : text.length;
    })
  );
  let head = text.slice(0, firstMarker).trim();
  const tail = text.slice(firstMarker);

  const phones = [];
  for (let guard = 0; guard < 8; guard++) {
    const multi = head.match(/(?:^|\s)((?:\+\d{1,3}\s)?0?\d{2,4}[\s-]\d{3,4}(?:\s\d{3,4}){1,2})$/);
    if (multi && digitCount(multi[1]) >= 8) {
      phones.unshift(multi[1].trim());
      head = head.slice(0, head.length - multi[0].length).trim();
      continue;
    }
    const parts = head.split(' ');
    const last = parts[parts.length - 1] || '';
    if (PHONE_TOKEN_RE.test(last) && digitCount(last) >= 7) {
      phones.unshift(last);
      parts.pop();
      head = parts.join(' ').trim();
      continue;
    }
    break;
  }
  out.address = head.replace(/[،,\s]+$/, '').trim();
  out.phones = phones;

  const closed = tail.match(/روزهای?\s*تعطیل\s*:\s*(.*?)(?=\s*ساعات?\s*کار\s*:|\s*https?:\/\/|\s*\bwww\.|\s*mailto:|\s*[\w.+-]+@|$)/i);
  if (closed) out.closedDays = closed[1].replace(/^[\s\-–.]+|[\s\-–.]+$/g, '').trim();

  const hours = tail.match(/ساعات?\s*کار\s*:\s*([0-9۰-۹٠-٩:\s\-–تاالیو]+?)(?=\s*https?:\/\/|\s*\bwww\.|\s*mailto:|\s*[\w.+-]+@|\s*مسیریابی|$)/i);
  if (hours) out.hours = hours[1].trim().replace(/[\s\-–]+$/, '');

  const web = tail.match(/(https?:\/\/[^\s]+|\bwww\.[^\s]+)/i);
  if (web && /[a-z0-9-]+\.[a-z]{2,}/i.test(web[1].replace(/^https?:\/\//i, '').replace(/^www\./i, ''))) {
    out.website = /^https?:/i.test(web[1]) ? web[1] : `http://${web[1]}`;
  }

  const email = tail.replace(/mailto:/gi, ' ').match(/[\w.+-]+@[\w-]+\.[\w.-]+/);
  if (email) out.email = email[0].replace(/[.]+$/, '');

  return out;
}

module.exports = { looksLikeContactBlob, parseGalleryContactBlob };
