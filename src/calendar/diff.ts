import type { NormalizedEvent, ExistingCalendarEvent, DiffResult } from '../types/index.js';
import { formatInTimeZone } from 'date-fns-tz';
import { TIMEZONE } from '../types/index.js';
import { generateSummary } from '../normalizer/index.js';
import { createChildLogger } from '../utils/logger.js';

const log = createChildLogger('calendar:diff');

function buildDescription(issueId: string): string {
  return [
    `poppins_issue_id=${issueId}`,
    `poppins_url=https://smartsitter.jp/parent/issues/${issueId}`,
  ].join('\n');
}

function toCalendarDateTime(date: Date): string {
  return formatInTimeZone(date, TIMEZONE, "yyyy-MM-dd'T'HH:mm:ssXXX");
}

function isSameEvent(event: NormalizedEvent, existing: ExistingCalendarEvent): boolean {
  const expectedSummary = generateSummary(event.sitterName, event.status);
  const expectedDescription = buildDescription(event.issueId);
  const expectedStartDateTime = toCalendarDateTime(event.start);
  const expectedEndDateTime = toCalendarDateTime(event.end);

  const summaryMatch = existing.summary === expectedSummary;
  const descriptionMatch = existing.description === expectedDescription;
  const startMatch = existing.start.getTime() === event.start.getTime();
  const endMatch = existing.end.getTime() === event.end.getTime();
  const startDateTimeMatch = existing.startDateTime ? existing.startDateTime === expectedStartDateTime : true;
  const endDateTimeMatch = existing.endDateTime ? existing.endDateTime === expectedEndDateTime : true;
  const startTimeZoneMatch = existing.startTimeZone ? existing.startTimeZone === TIMEZONE : true;
  const endTimeZoneMatch = existing.endTimeZone ? existing.endTimeZone === TIMEZONE : true;

  return summaryMatch
    && descriptionMatch
    && startMatch
    && endMatch
    && startDateTimeMatch
    && endDateTimeMatch
    && startTimeZoneMatch
    && endTimeZoneMatch;
}

export function calculateDiff(
  scrapedEvents: NormalizedEvent[],
  existingEvents: ExistingCalendarEvent[]
): DiffResult {
  const existingByIssueId = new Map<string, ExistingCalendarEvent>();
  for (const existing of existingEvents) {
    existingByIssueId.set(existing.issueId, existing);
  }

  const scrapedIssueIds = new Set<string>();
  for (const event of scrapedEvents) {
    scrapedIssueIds.add(event.issueId);
  }

  const toCreate: NormalizedEvent[] = [];
  const toUpdate: Array<{ event: NormalizedEvent; gcalEventId: string }> = [];
  const toSkip: NormalizedEvent[] = [];

  for (const event of scrapedEvents) {
    const existing = existingByIssueId.get(event.issueId);

    if (!existing) {
      toCreate.push(event);
    } else if (isSameEvent(event, existing)) {
      toSkip.push(event);
    } else {
      toUpdate.push({ event, gcalEventId: existing.gcalEventId });
    }
  }

  const toDelete: Array<{ issueId: string; gcalEventId: string }> = [];
  for (const existing of existingEvents) {
    if (!scrapedIssueIds.has(existing.issueId)) {
      toDelete.push({
        issueId: existing.issueId,
        gcalEventId: existing.gcalEventId,
      });
    }
  }

  log.info({
    create: toCreate.length,
    update: toUpdate.length,
    delete: toDelete.length,
    skip: toSkip.length,
  }, 'Diff calculated');

  return { toCreate, toUpdate, toDelete, toSkip };
}
