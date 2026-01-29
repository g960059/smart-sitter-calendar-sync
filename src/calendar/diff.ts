import type { NormalizedEvent, ExistingCalendarEvent, DiffResult } from '../types/index.js';
import { generateSummary } from '../normalizer/index.js';
import { createChildLogger } from '../utils/logger.js';

const log = createChildLogger('calendar:diff');

function buildDescription(issueId: string): string {
  return [
    `poppins_issue_id=${issueId}`,
    `poppins_url=https://smartsitter.jp/parent/issues/${issueId}`,
  ].join('\n');
}

function isSameEvent(event: NormalizedEvent, existing: ExistingCalendarEvent): boolean {
  const expectedSummary = generateSummary(event.sitterName, event.status);
  const expectedDescription = buildDescription(event.issueId);

  const summaryMatch = existing.summary === expectedSummary;
  const descriptionMatch = existing.description === expectedDescription;
  const startMatch = existing.start.getTime() === event.start.getTime();
  const endMatch = existing.end.getTime() === event.end.getTime();

  return summaryMatch && descriptionMatch && startMatch && endMatch;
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
