import { tehranClock } from './galleryHours';
import { toPersianDigits } from './persianUtils';

/** When the visitor plans to go: `day` days from today (0 = today), `hour` in Tehran or null for the default. */
export interface VisitChoice {
  day: number;
  hour: number | null;
}

export const NOW_CHOICE: VisitChoice = { day: 0, hour: null };
export const VISIT_DAYS = 7;
export const VISIT_HOURS = [11, 12, 13, 14, 15, 16, 17, 18, 19];

/** The moment the route is planned for. Opening days and closed days are judged on its date. */
export function visitDate(choice: VisitChoice, now: Date = new Date()): Date {
  const shifted = now.getTime() + choice.day * 86_400_000;
  if (choice.hour === null) return new Date(shifted);
  return new Date(shifted + (choice.hour * 60 - tehranClock(new Date(shifted)).minutes) * 60_000);
}

/** Start of the tour in minutes after midnight: the chosen hour, else now (gallery hours) or 16:00. */
export function startMinutes(choice: VisitChoice, now: Date = new Date()): number {
  if (choice.hour !== null) return choice.hour * 60;
  const { minutes } = tehranClock(now);
  return choice.day === 0 && minutes >= 11 * 60 && minutes <= 20 * 60 ? minutes : 16 * 60;
}

/** The traffic setting that matches the planned time, so a Friday plan is not timed as a rush evening. */
export function trafficFor(choice: VisitChoice, now: Date = new Date()): 'normal' | 'peak' | 'weekend' {
  const day = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Tehran', weekday: 'short' }).format(visitDate(choice, now));
  if (day === 'Fri') return 'weekend';
  return startMinutes(choice, now) >= 16 * 60 ? 'peak' : 'normal';
}

/** «امروز»، «فردا، جمعه ۱۱ دی»، «شنبه ۱۲ دی» … */
export function visitDayLabel(day: number, isEn: boolean, now: Date = new Date()): string {
  const date = visitDate({ day, hour: null }, now);
  const format = new Intl.DateTimeFormat(isEn ? 'en-GB' : 'fa-IR-u-ca-persian', {
    timeZone: 'Asia/Tehran',
    weekday: 'long',
    day: 'numeric',
    month: 'long'
  }).formatToParts(date);
  const get = (type: string) => format.find((p) => p.type === type)?.value || '';
  const name = `${get('weekday')} ${get('day')} ${get('month')}`;
  if (day === 0) return isEn ? `Today, ${name}` : `امروز، ${name}`;
  if (day === 1) return isEn ? `Tomorrow, ${name}` : `فردا، ${name}`;
  return name;
}

export function visitHourLabel(hour: number | null, day: number, isEn: boolean): string {
  if (hour === null) {
    if (day === 0) return isEn ? 'From now' : 'از همین حالا';
    return isEn ? 'From 16:00' : `از ساعت ${toPersianDigits(16)}`;
  }
  return isEn ? `From ${hour}:00` : `از ساعت ${toPersianDigits(hour)}`;
}
