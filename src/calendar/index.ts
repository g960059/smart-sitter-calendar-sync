import type { NormalizedEvent, SyncResult, SyncError } from '../types/index.js';
import { createChildLogger } from '../utils/logger.js';
import { GoogleCalendarClient } from './client.js';
import { calculateDiff } from './diff.js';
import { generateSummary } from '../normalizer/index.js';
import { formatInTimeZone } from 'date-fns-tz';
import { TIMEZONE } from '../types/index.js';

const log = createChildLogger('calendar');

const BATCH_SIZE = 10;
const BATCH_DELAY_MS = 100;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface CalendarSyncOptions {
  calendarId: string;
  serviceAccountKey: string | Record<string, unknown>;
  dryRun?: boolean;
  force?: boolean;
}

export class CalendarSync {
  private client: GoogleCalendarClient;
  private dryRun: boolean;
  private force: boolean;

  constructor(options: CalendarSyncOptions) {
    this.client = new GoogleCalendarClient(options.calendarId, options.serviceAccountKey);
    this.dryRun = options.dryRun ?? false;
    this.force = options.force ?? false;
  }

  async sync(events: NormalizedEvent[]): Promise<SyncResult> {
    const startTime = Date.now();
    const errors: SyncError[] = [];
    let created = 0;
    let updated = 0;
    let deleted = 0;

    log.info({ eventCount: events.length, dryRun: this.dryRun }, 'Starting calendar sync');

    const existingEvents = await this.client.getExistingEvents();
    let diff = calculateDiff(events, existingEvents);

    if (this.force && diff.toSkip.length > 0) {
      const existingByIssueId = new Map(existingEvents.map((event) => [event.issueId, event]));
      const forcedUpdates = diff.toSkip
        .map((event) => {
          const existing = existingByIssueId.get(event.issueId);
          return existing ? { event, gcalEventId: existing.gcalEventId } : null;
        })
        .filter((item): item is { event: NormalizedEvent; gcalEventId: string } => item !== null);

      diff = {
        ...diff,
        toUpdate: [...diff.toUpdate, ...forcedUpdates],
        toSkip: [],
      };
      log.info({ forcedUpdates: forcedUpdates.length }, 'Force sync enabled');
    }

    if (this.dryRun) {
      this.logDryRunSummary(diff);
      return {
        created: diff.toCreate.length,
        updated: diff.toUpdate.length,
        deleted: diff.toDelete.length,
        skipped: diff.toSkip.length,
        errors: [],
        durationMs: Date.now() - startTime,
      };
    }

    for (let i = 0; i < diff.toCreate.length; i += BATCH_SIZE) {
      const batch = diff.toCreate.slice(i, i + BATCH_SIZE);

      for (const event of batch) {
        try {
          const summary = generateSummary(event.sitterName, event.status);
          const description = this.client.buildDescription(event.issueId);
          await this.client.createEvent(summary, description, event.start, event.end);
          created++;
        } catch (error) {
          errors.push({
            issueId: event.issueId,
            step: 'gcal',
            message: 'Failed to create event',
            detail: error instanceof Error ? error.message : String(error),
          });
        }
      }

      if (i + BATCH_SIZE < diff.toCreate.length) {
        await sleep(BATCH_DELAY_MS);
      }
    }

    for (let i = 0; i < diff.toUpdate.length; i += BATCH_SIZE) {
      const batch = diff.toUpdate.slice(i, i + BATCH_SIZE);

      for (const { event, gcalEventId } of batch) {
        try {
          const summary = generateSummary(event.sitterName, event.status);
          const description = this.client.buildDescription(event.issueId);
          await this.client.updateEvent(gcalEventId, summary, description, event.start, event.end);
          updated++;
        } catch (error) {
          errors.push({
            issueId: event.issueId,
            step: 'gcal',
            message: 'Failed to update event',
            detail: error instanceof Error ? error.message : String(error),
          });
        }
      }

      if (i + BATCH_SIZE < diff.toUpdate.length) {
        await sleep(BATCH_DELAY_MS);
      }
    }

    for (let i = 0; i < diff.toDelete.length; i += BATCH_SIZE) {
      const batch = diff.toDelete.slice(i, i + BATCH_SIZE);

      for (const { issueId, gcalEventId } of batch) {
        try {
          await this.client.deleteEvent(gcalEventId);
          deleted++;
        } catch (error) {
          errors.push({
            issueId,
            step: 'gcal',
            message: 'Failed to delete event',
            detail: error instanceof Error ? error.message : String(error),
          });
        }
      }

      if (i + BATCH_SIZE < diff.toDelete.length) {
        await sleep(BATCH_DELAY_MS);
      }
    }

    const result: SyncResult = {
      created,
      updated,
      deleted,
      skipped: diff.toSkip.length,
      errors,
      durationMs: Date.now() - startTime,
    };

    log.info(result, 'Calendar sync complete');

    return result;
  }

  private logDryRunSummary(diff: ReturnType<typeof calculateDiff>): void {
    console.log('\n=== DRY RUN SUMMARY ===\n');
    console.log(`追加予定: ${diff.toCreate.length}件`);
    console.log(`更新予定: ${diff.toUpdate.length}件`);
    console.log(`削除予定: ${diff.toDelete.length}件`);
    console.log(`スキップ: ${diff.toSkip.length}件`);
    console.log('\n詳細:');

    for (const event of diff.toCreate) {
      const summary = generateSummary(event.sitterName, event.status);
      const dateStr = formatInTimeZone(event.start, TIMEZONE, 'yyyy-MM-dd');
      const startTime = formatInTimeZone(event.start, TIMEZONE, 'HH:mm');
      const endTime = formatInTimeZone(event.end, TIMEZONE, 'HH:mm');
      console.log(`  [CREATE] issue_id=${event.issueId} ${summary} ${dateStr} ${startTime}-${endTime}`);
    }

    for (const { event } of diff.toUpdate) {
      const summary = generateSummary(event.sitterName, event.status);
      console.log(`  [UPDATE] issue_id=${event.issueId} ${summary}`);
    }

    for (const { issueId } of diff.toDelete) {
      console.log(`  [DELETE] issue_id=${issueId} (一覧から消失)`);
    }

    console.log('\n');
  }
}

export { GoogleCalendarClient } from './client.js';
export { calculateDiff } from './diff.js';
