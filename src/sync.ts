import type { SyncResult, SyncError, SyncOptions } from './types/index.js';
import { getConfig } from './config/index.js';
import { Scraper } from './scraper/index.js';
import { normalizeIssues } from './normalizer/index.js';
import { CalendarSync } from './calendar/index.js';
import { NotificationService } from './notification/index.js';
import { createChildLogger } from './utils/logger.js';
import { mkdir, writeFile } from 'fs/promises';
import { join } from 'path';

const log = createChildLogger('sync');

async function ensureLogsDir(): Promise<string> {
  const logsDir = './logs';
  await mkdir(logsDir, { recursive: true });
  return logsDir;
}

function getTimestamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

export async function runSync(options: SyncOptions): Promise<SyncResult> {
  const startTime = Date.now();
  const config = getConfig();
  const allErrors: SyncError[] = [];
  let scraper: Scraper | null = null;
  let currentStep = 'init';
  let lastUrl = '';

  const notification = new NotificationService({
    webhookUrl: config.slack.webhookUrl,
  });

  try {
    currentStep = 'scrape';
    log.info({ dryRun: options.dryRun }, 'Starting sync');

    scraper = new Scraper({
      headless: config.headless,
      email: config.smartsitter.email,
      password: config.smartsitter.password,
    });

    await scraper.initialize();
    await scraper.login();

    const scrapeResult = await scraper.scrapeAll();
    lastUrl = scraper.getCurrentUrl();
    allErrors.push(...scrapeResult.errors);

    if (scrapeResult.issues.length === 0 && scrapeResult.errors.length > 0) {
      throw new Error('Scraping failed: no issues found');
    }

    log.info({
      scraped: scrapeResult.issues.length,
      pages: scrapeResult.pageCount,
      parseErrors: scrapeResult.parseErrorCount,
    }, 'Scraping complete');

    currentStep = 'normalize';
    const normalizeResult = normalizeIssues(scrapeResult.issues);
    allErrors.push(...normalizeResult.errors);

    log.info({
      normalized: normalizeResult.events.length,
      filtered: normalizeResult.filteredCount,
      errors: normalizeResult.errors.length,
    }, 'Normalization complete');

    currentStep = 'gcal';
    const calendarSync = new CalendarSync({
      calendarId: config.google.calendarId,
      serviceAccountKey: config.google.serviceAccountKey,
      dryRun: options.dryRun,
      force: options.force,
    });

    const syncResult = await calendarSync.sync(normalizeResult.events);
    allErrors.push(...syncResult.errors);

    const result: SyncResult = {
      created: syncResult.created,
      updated: syncResult.updated,
      deleted: syncResult.deleted,
      skipped: syncResult.skipped,
      errors: allErrors,
      durationMs: Date.now() - startTime,
    };

    log.info(result, 'Sync completed successfully');

    return result;

  } catch (error) {
    log.error({ err: error, step: currentStep }, 'Sync failed');

    const logsDir = await ensureLogsDir();
    const timestamp = getTimestamp();
    let screenshotPath: string | undefined;
    let htmlPath: string | undefined;

    if (scraper) {
      try {
        screenshotPath = join(logsDir, `error-${timestamp}.png`);
        await scraper.takeScreenshot(screenshotPath);
      } catch {
        log.warn('Failed to take error screenshot');
      }

      try {
        htmlPath = join(logsDir, `error-${timestamp}.html`);
        await scraper.saveHtml(htmlPath);
      } catch {
        log.warn('Failed to save error HTML');
      }
    }

    const syncError: SyncError = {
      step: currentStep as SyncError['step'],
      message: error instanceof Error ? error.message : String(error),
      detail: error instanceof Error ? error.stack : undefined,
    };
    allErrors.push(syncError);

    try {
      await notification.sendFailureNotification({
        step: currentStep,
        url: lastUrl,
        errors: allErrors,
        screenshotPath,
        htmlPath,
      });
    } catch (notifyError) {
      log.error({ error: notifyError }, 'Failed to send failure notification');
    }

    return {
      created: 0,
      updated: 0,
      deleted: 0,
      skipped: 0,
      errors: allErrors,
      durationMs: Date.now() - startTime,
    };

  } finally {
    if (scraper) {
      await scraper.close();
    }
  }
}
