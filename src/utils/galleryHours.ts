import { GALLERY_HOURS, GalleryHours } from '../data/corrections';
import { toPersianDigits } from './persianUtils';

/** Visiting status of a gallery, in Tehran time. Unverified galleries never get «باز» or «بسته». */
export type OpenState = 'open' | 'later' | 'closed' | 'unverified';

const MAX_AGE_DAYS = 60;
const DAY_FA = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];
const DAY_EN = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

export function verifiedHours(galleryId: number, now: Date = new Date()): GalleryHours | null {
  const h = GALLERY_HOURS[galleryId];
  if (!h) return null;
  const age = (now.getTime() - Date.parse(`${h.checked}T00:00:00+03:30`)) / 86_400_000;
  return age > MAX_AGE_DAYS ? null : h;
}

/** Weekday (Saturday = 0) and minutes after midnight in Tehran. */
export function tehranClock(now: Date = new Date()): { day: number; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Tehran', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
  return { day: DAY_EN.indexOf(get('weekday')), minutes: Number(get('hour')) * 60 + Number(get('minute')) };
}

function clock(min: number, isEn: boolean): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  const s = m ? `${h}:${String(m).padStart(2, '0')}` : `${h}`;
  return isEn ? (m ? s : `${s}:00`) : toPersianDigits(s);
}

export function formatWindow(w: [number, number], isEn = false): string {
  return isEn ? `${clock(w[0], true)}–${clock(w[1], true)}` : `${clock(w[0], false)} تا ${clock(w[1], false)}`;
}

/** true only when we know the gallery is closed all of today. */
export function isClosedToday(galleryId: number, now: Date = new Date()): boolean {
  const h = verifiedHours(galleryId, now);
  return !!h && !h.closedDayUnknown && h.week[tehranClock(now).day] === null;
}

/** Today's verified hours in the form the route planner parses, or null. */
export function todayHoursText(galleryId: number, now: Date = new Date()): string | null {
  const w = verifiedHours(galleryId, now)?.week[tehranClock(now).day];
  if (!w) return null;
  const t = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
  return `${t(w[0])} - ${t(w[1])}`;
}

function nextVisit(h: GalleryHours, day: number, isEn: boolean): string {
  for (let step = 1; step <= 7; step++) {
    const d = (day + step) % 7;
    const w = h.week[d];
    if (!w) continue;
    const name = step === 1 ? (isEn ? 'tomorrow' : 'فردا') : isEn ? DAY_EN[d] : DAY_FA[d];
    return isEn ? `${name} from ${clock(w[0], true)}` : `${name} از ${clock(w[0], false)}`;
  }
  return '';
}

export function openStatus(galleryId: number, isEn = false, now: Date = new Date()): { state: OpenState; text: string; short: string } {
  const h = verifiedHours(galleryId, now);
  if (!h || h.closedDayUnknown) {
    const text = h ? (isEn ? 'Closed day not announced' : 'روز تعطیل اعلام نشده') : isEn ? 'Hours not confirmed' : 'تأیید نشده';
    return { state: 'unverified', text, short: h ? formatWindow(h.week[tehranClock(now).day]!, isEn) : text };
  }
  const { day, minutes } = tehranClock(now);
  const w = h.week[day];
  if (w && minutes < w[0]) {
    const text = isEn ? `Opens today at ${clock(w[0], true)}` : `امروز از ${clock(w[0], false)} باز می‌شود`;
    return { state: 'later', text, short: isEn ? `Today ${formatWindow(w, true)}` : `امروز ${formatWindow(w)}` };
  }
  if (w && minutes < w[1]) {
    const text = isEn ? `Open today until ${clock(w[1], true)}` : `امروز باز است، تا ساعت ${clock(w[1], false)}`;
    return { state: 'open', text, short: isEn ? `Open until ${clock(w[1], true)}` : `باز تا ${clock(w[1], false)}` };
  }
  const next = nextVisit(h, day, isEn);
  return {
    state: 'closed',
    text: isEn ? `Closed now. Next visit: ${next}` : `الان بسته است. بازدید بعدی: ${next}`,
    short: w ? (isEn ? 'Closed now' : 'الان بسته') : isEn ? 'Closed today' : 'امروز تعطیل'
  };
}

/** «شنبه تا پنجشنبه: ۱۵ تا ۱۹» … one line per distinct hours, then the closed days. */
export function scheduleLines(h: GalleryHours, isEn = false): string[] {
  const groups = new Map<string, number[]>();
  h.week.forEach((w, d) => {
    const key = w ? formatWindow(w, isEn) : '';
    groups.set(key, [...(groups.get(key) || []), d]);
  });
  const names = isEn ? DAY_EN : DAY_FA;
  const label = (days: number[]) => {
    const runs: number[][] = [];
    for (const d of days) {
      const last = runs[runs.length - 1];
      if (last && last[last.length - 1] === d - 1) last.push(d);
      else runs.push([d]);
    }
    return runs
      .map((r) => (r.length > 2 ? `${names[r[0]]} ${isEn ? 'to' : 'تا'} ${names[r[r.length - 1]]}` : r.map((d) => names[d]).join(isEn ? ', ' : ' و ')))
      .join(isEn ? ', ' : '، ');
  };
  if (h.closedDayUnknown) {
    return [...groups.keys()].map((k) => `${isEn ? 'Hours' : 'ساعت'}: ${k}`);
  }
  const everyDay = groups.size === 1 && !groups.has('');
  const lines = [...groups].filter(([k]) => k).map(([k, days]) => `${everyDay ? (isEn ? 'Every day' : 'هر روز') : label(days)}: ${k}`);
  const closed = groups.get('');
  if (closed) lines.push(`${isEn ? 'Closed' : 'تعطیل'}: ${label(closed)}${h.byAppointment ? (isEn ? ' (by appointment)' : ' (بازدید با هماهنگی)') : ''}`);
  return lines;
}
