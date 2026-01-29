import type { RawIssue, NormalizedEvent, IssueStatus, SyncError } from '../types/index.js';
import { ISSUE_STATUSES } from '../types/index.js';
import { createTokyoDate, isWithinSyncWindow, toTokyoTime } from '../utils/date.js';
import { createChildLogger } from '../utils/logger.js';

const log = createChildLogger('normalizer');

const DATE_REGEX = /^(\d{4})年(\d{2})月(\d{2})日\((.)\)$/;
const TIME_REGEX = /^(\d{1,2}):(\d{2})〜(\d{1,2}):(\d{2})/;

export function parseDate(dateStr: string): Date | null {
  const match = dateStr.match(DATE_REGEX);
  if (!match) return null;

  const [, yearStr, monthStr, dayStr] = match;
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);
  const day = parseInt(dayStr, 10);

  return createTokyoDate(year, month, day, 0, 0);
}

export function parseTimeRange(timeRangeStr: string): { startHour: number; startMinute: number; endHour: number; endMinute: number } | null {
  const match = timeRangeStr.match(TIME_REGEX);
  if (!match) return null;

  const [, startHourStr, startMinuteStr, endHourStr, endMinuteStr] = match;

  return {
    startHour: parseInt(startHourStr, 10),
    startMinute: parseInt(startMinuteStr, 10),
    endHour: parseInt(endHourStr, 10),
    endMinute: parseInt(endMinuteStr, 10),
  };
}

export function parseStatus(statusStr: string): IssueStatus | null {
  const trimmed = statusStr.trim();
  if (ISSUE_STATUSES.includes(trimmed as IssueStatus)) {
    return trimmed as IssueStatus;
  }
  return null;
}

export function generateSummary(sitterName: string, status: IssueStatus): string {
  if (status === '確定済') {
    return `シッター: ${sitterName}`;
  }
  return `シッター: ${sitterName}（${status}）`;
}

export interface NormalizeResult {
  events: NormalizedEvent[];
  errors: SyncError[];
  filteredCount: number;
}

export function normalizeIssue(raw: RawIssue): NormalizedEvent | SyncError {
  const parsedDate = parseDate(raw.date);
  if (!parsedDate) {
    return {
      issueId: raw.issueId,
      step: 'parse',
      message: `Invalid date format: ${raw.date}`,
    };
  }

  const timeRange = parseTimeRange(raw.timeRange);
  if (!timeRange) {
    return {
      issueId: raw.issueId,
      step: 'parse',
      message: `Invalid time range format: ${raw.timeRange}`,
    };
  }

  const status = parseStatus(raw.status);
  if (!status) {
    return {
      issueId: raw.issueId,
      step: 'parse',
      message: `Invalid status: ${raw.status}`,
    };
  }

  const tokyoDate = toTokyoTime(parsedDate);
  const year = tokyoDate.getFullYear();
  const month = tokyoDate.getMonth() + 1;
  const day = tokyoDate.getDate();

  const start = createTokyoDate(year, month, day, timeRange.startHour, timeRange.startMinute);
  const end = createTokyoDate(year, month, day, timeRange.endHour, timeRange.endMinute);

  return {
    issueId: raw.issueId,
    sitterName: raw.sitterName,
    start,
    end,
    status,
  };
}

export function normalizeIssues(rawIssues: RawIssue[]): NormalizeResult {
  const events: NormalizedEvent[] = [];
  const errors: SyncError[] = [];
  let filteredCount = 0;

  for (const raw of rawIssues) {
    const result = normalizeIssue(raw);

    if ('step' in result) {
      errors.push(result);
      log.warn({ issueId: raw.issueId, error: result.message }, 'Parse error');
      continue;
    }

    if (!isWithinSyncWindow(result.start)) {
      filteredCount++;
      log.debug({ issueId: raw.issueId, start: result.start }, 'Filtered out of sync window');
      continue;
    }

    events.push(result);
  }

  log.info({
    total: rawIssues.length,
    normalized: events.length,
    filtered: filteredCount,
    errors: errors.length,
  }, 'Normalization complete');

  return { events, errors, filteredCount };
}
