import { addDays, subHours, startOfDay, endOfDay, isWithinInterval } from 'date-fns';
import { toZonedTime, fromZonedTime } from 'date-fns-tz';
import { TIMEZONE, SYNC_WINDOW } from '../types/index.js';

export function nowInTokyo(): Date {
  return toZonedTime(new Date(), TIMEZONE);
}

export function toTokyoTime(date: Date): Date {
  return toZonedTime(date, TIMEZONE);
}

export function fromTokyoTime(date: Date): Date {
  return fromZonedTime(date, TIMEZONE);
}

export interface SyncWindowRange {
  start: Date;
  end: Date;
}

export function getSyncWindow(): SyncWindowRange {
  const now = nowInTokyo();
  return {
    start: subHours(now, SYNC_WINDOW.PAST_HOURS),
    end: endOfDay(addDays(now, SYNC_WINDOW.FUTURE_DAYS)),
  };
}

export function isWithinSyncWindow(date: Date): boolean {
  const window = getSyncWindow();
  return isWithinInterval(date, { start: window.start, end: window.end });
}

export function createTokyoDate(year: number, month: number, day: number, hour: number, minute: number): Date {
  const localDate = new Date(year, month - 1, day, hour, minute, 0, 0);
  return fromZonedTime(localDate, TIMEZONE);
}
