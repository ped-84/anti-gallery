// Which of a gallery's shows is the current one, and which announced shows the sync takes.
// Scores are Persian dates as numbers: 1405/10/11 -> 14051011.
const PERSIAN_MONTHS = {
  'فروردین': 1, 'اردیبهشت': 2, 'خرداد': 3, 'تیر': 4, 'مرداد': 5, 'شهریور': 6,
  'مهر': 7, 'آبان': 8, 'آذر': 9, 'دی': 10, 'بهمن': 11, 'اسفند': 12
};

function parsePersianSingleDateScore(text, fallbackScore = 0) {
  const part = String(text || '').trim();
  if (!part) return fallbackScore;
  const enStr = part.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).trim();
  const yearMatch = enStr.match(/\b(14\d{2})\b/);
  const year = yearMatch ? parseInt(yearMatch[1], 10) : 1405;
  let month = 0;
  for (const [mName, mNum] of Object.entries(PERSIAN_MONTHS)) {
    if (part.includes(mName)) { month = mNum; break; }
  }
  const numbers = enStr.match(/\b(\d{1,2})\b/g);
  let day = 1;
  if (numbers) {
    for (const n of numbers) {
      const val = parseInt(n, 10);
      if (val >= 1 && val <= 31) { day = val; break; }
    }
  }
  if (!month) return fallbackScore;
  return year * 10000 + month * 100 + day;
}

function parsePersianEndDateToScore(fullRange, closingDate) {
  const text = (closingDate || fullRange || '').trim();
  if (!text || text.includes('ادامه نمایشگاه')) return 99999999;
  const part = text.includes('تا') ? text.split('تا')[1].trim() : text;
  return parsePersianSingleDateScore(part, 99999999);
}

/**
 * Should `nextEx` replace `curEx` as the gallery's current show?
 * A show that has opened always beats one that has not: an announced show never hides a running one.
 * Between two opened shows the newer one wins; between two announced shows, the one that opens first.
 */
function isNewerExhibitionCandidate(nextEx, curEx, todayScore) {
  if (!nextEx) return false;
  if (!curEx) return true;
  const curEnd = parsePersianEndDateToScore(curEx.fullDateRange, curEx.closingDate);
  if (curEnd < todayScore) return true;
  // The same show read again carries its newest dates, also when it was postponed.
  if (curEx.eventId && nextEx.eventId === curEx.eventId) return true;

  const nextOpen = parsePersianSingleDateScore(nextEx.openingDate, 0);
  const curOpen = parsePersianSingleDateScore(curEx.openingDate, 0);
  const nextOpened = nextOpen <= todayScore;
  const curOpened = curOpen <= todayScore;
  if (nextOpened !== curOpened) return nextOpened;
  if (nextOpen !== curOpen) return nextOpened ? nextOpen > curOpen : nextOpen < curOpen;

  const nextId = Number(nextEx.eventId || 0);
  const curId = Number(curEx.eventId || 0);
  // Real GalleryInfo IDs (> 0) take precedence over negative Darz/manual placeholders on the same date
  if (nextId > 0 && curId <= 0) return true;
  if (curId > 0 && nextId <= 0) return false;
  return nextId >= curId;
}

/** Days from `now` (Tehran calendar) to the start date galleryinfo sends ("2027-01-01T00:00:00"). */
function daysUntilStart(dateS, now = new Date()) {
  const day = String(dateS || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran' }).format(now);
  return Math.round((Date.parse(day) - Date.parse(today)) / 86400000);
}

/** The Persian weekday of that start date, or '' when galleryinfo sends none. */
function weekdayFa(dateS) {
  const day = String(dateS || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return '';
  return new Intl.DateTimeFormat('fa-IR', { weekday: 'long', timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`));
}

/** Announced shows the site takes: the ones opening within a week, so «این هفته» stays this week. */
const UPCOMING_DAYS = 7;
function takeUpcoming(events, known, now = new Date(), stored = new Set()) {
  const seen = new Set(known.map((e) => e.Id));
  return events.filter((e) => {
    const days = daysUntilStart(e.DateS, now);
    // A show we already hold is read again however far it moved, so a postponed one gets its new date.
    if (days === null || days < 0 || (days > UPCOMING_DAYS && !stored.has(e.Id)) || seen.has(e.Id)) return false;
    seen.add(e.Id);
    return true;
  });
}

/** «نمایشگاه انفرادی …», «گروهی» or nothing: the kind of show, not who made it. */
function isPlaceholderArtist(artist) {
  const text = String(artist || '').trim();
  return !text || /^(نمایشگاه\s+)?(انفرادی|گروهی)(\s|$)/.test(text);
}

/** A real name an earlier read holds for the same show (same id, or same title and opening day). */
function knownArtist(shows, eventId, title, openingDate) {
  const norm = (t) => String(t || '').replace(/[\s\u200c«»"'.؛،:!؟-]/g, '').replace(/ي/g, 'ی').replace(/ك/g, 'ک');
  const day = parsePersianSingleDateScore(openingDate, 0);
  return shows.find((x) => x && !isPlaceholderArtist(x.artist) && (x.eventId === eventId
    || (norm(title) && norm(x.title) === norm(title) && parsePersianSingleDateScore(x.openingDate, 0) === day))) || null;
}

module.exports = {
  parsePersianSingleDateScore, parsePersianEndDateToScore, isNewerExhibitionCandidate,
  daysUntilStart, weekdayFa, takeUpcoming, UPCOMING_DAYS,
  isPlaceholderArtist, knownArtist
};
