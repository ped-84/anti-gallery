import type { Gallery } from '../types/gallery';
import { tehranClock } from './galleryHours';
import { waitsForOpening } from './routeEligibility';
import { toPersianDigits } from './persianUtils';

/** When the visitor plans to go: `day` days from today (0 = today), `hour` in Tehran or null for the default. */
export interface VisitChoice {
  day: number;
  hour: number | null;
  /** Tehran date `day` was counted from, so a tab left open past midnight keeps the chosen date. */
  from?: string;
}

export const NOW_CHOICE: VisitChoice = { day: 0, hour: null };
export const VISIT_DAYS = 7;
export const VISIT_HOURS = [11, 12, 13, 14, 15, 16, 17, 18, 19];

const tehranDate = (now: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran' }).format(now);
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

export function chooseVisit(day: number, hour: number | null, now: Date = new Date()): VisitChoice {
  return { day, hour, from: tehranDate(now) };
}

/** Days from today to the chosen date. */
export function effectiveDay(choice: VisitChoice, now: Date = new Date()): number {
  return choice.from ? Math.max(0, choice.day - daysBetween(choice.from, tehranDate(now))) : choice.day;
}

/** The Tehran date picked by hand ('' while nothing is picked); it does not move at midnight. */
export function chosenDate(choice: VisitChoice): string {
  return choice.from ? new Date(Date.parse(choice.from) + choice.day * 86_400_000).toISOString().slice(0, 10) : '';
}

/** The planned time of a shared route: `?day=2027-01-01&hour=16`. */
export function visitQuery(choice: VisitChoice, now: Date = new Date()): string {
  if (!effectiveDay(choice, now) && choice.hour === null) return '';
  return `&day=${tehranDate(visitDate(choice, now))}${choice.hour === null ? '' : `&hour=${choice.hour}`}`;
}

/** null when the link names no time, or a date that has passed or is more than the offered days away. */
export function visitFromQuery(day: string | null, hour: string | null, now: Date = new Date()): VisitChoice | null {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const offset = daysBetween(tehranDate(now), day);
  if (!(offset >= 0 && offset < VISIT_DAYS)) return null;
  return chooseVisit(offset, VISIT_HOURS.includes(Number(hour)) ? Number(hour) : null, now);
}

/** The first day from the chosen one on which none of these stops is still waiting for its opening. */
export function dayWhenOpen(galleries: Gallery[], choice: VisitChoice, now: Date = new Date()): VisitChoice {
  const chosen = effectiveDay(choice, now);
  for (let day = chosen; day < VISIT_DAYS; day++) {
    const next = day === chosen ? choice : chooseVisit(day, choice.hour, now);
    if (!galleries.some((g) => waitsForOpening(g, visitDate(next, now)))) return next;
  }
  return choice;
}

/** The moment the route is planned for. Opening days and closed days are judged on its date. */
export function visitDate(choice: VisitChoice, now: Date = new Date()): Date {
  const shifted = now.getTime() + effectiveDay(choice, now) * 86_400_000;
  if (choice.hour === null) return new Date(shifted);
  return new Date(shifted + (choice.hour * 60 - tehranClock(new Date(shifted)).minutes) * 60_000);
}

/** Start of the tour in minutes after midnight: the chosen hour, else now (gallery hours) or 16:00. */
export function startMinutes(choice: VisitChoice, now: Date = new Date()): number {
  if (choice.hour !== null) return choice.hour * 60;
  const { minutes } = tehranClock(now);
  return effectiveDay(choice, now) === 0 && minutes >= 11 * 60 && minutes <= 20 * 60 ? minutes : 16 * 60;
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

export function visitHourLabel(hour: number | null, day: number, isEn: boolean, now: Date = new Date()): string {
  if (hour === null) {
    const { minutes } = tehranClock(now);
    // Outside gallery hours «now» is not when the tour starts.
    if (day === 0 && minutes >= 11 * 60 && minutes <= 20 * 60) return isEn ? 'From now' : 'از همین حالا';
    return isEn ? 'From 16:00' : `از ساعت ${toPersianDigits(16)}`;
  }
  return isEn ? `From ${hour}:00` : `از ساعت ${toPersianDigits(hour)}`;
}
