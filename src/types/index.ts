export const ISSUE_STATUSES = ['確定済', '要対応', 'シッター対応待ち'] as const;
export type IssueStatus = (typeof ISSUE_STATUSES)[number];

export interface RawIssue {
  issueId: string;
  sitterName: string;
  /** Format: "2026年01月31日(土)" */
  date: string;
  /** Format: "14:00〜18:00(4.0時間)【単発】" */
  timeRange: string;
  status: string;
}

export interface NormalizedEvent {
  issueId: string;
  sitterName: string;
  start: Date;
  end: Date;
  status: IssueStatus;
}

export interface CalendarEvent {
  gcalEventId?: string;
  issueId: string;
  summary: string;
  description: string;
  start: Date;
  end: Date;
}

export interface DiffResult {
  toCreate: NormalizedEvent[];
  toUpdate: Array<{
    event: NormalizedEvent;
    gcalEventId: string;
  }>;
  toDelete: Array<{
    issueId: string;
    gcalEventId: string;
  }>;
  toSkip: NormalizedEvent[];
}

export interface SyncResult {
  created: number;
  updated: number;
  deleted: number;
  skipped: number;
  errors: SyncError[];
  durationMs: number;
}

export interface SyncError {
  issueId?: string;
  step: 'scrape' | 'parse' | 'gcal' | 'auth' | 'notification';
  message: string;
  detail?: string;
}

export interface ExistingCalendarEvent {
  gcalEventId: string;
  issueId: string;
  summary: string;
  description: string;
  start: Date;
  end: Date;
  startDateTime?: string;
  endDateTime?: string;
  startTimeZone?: string;
  endTimeZone?: string;
}

export interface ScrapeResult {
  issues: RawIssue[];
  pageCount: number;
  parseErrorCount: number;
  errors: SyncError[];
}

export interface SyncOptions {
  dryRun: boolean;
  force: boolean;
  verbose: boolean;
}

export const POPPINS_MARKER = {
  ISSUE_ID_KEY: 'poppins_issue_id',
  URL_KEY: 'poppins_url',
  URL_BASE: 'https://smartsitter.jp/parent/issues/',
} as const;

export const TIMEZONE = 'Asia/Tokyo';

export const SYNC_WINDOW = {
  PAST_HOURS: 24,
  FUTURE_DAYS: 90,
} as const;
