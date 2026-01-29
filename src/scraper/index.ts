import { chromium, type Browser, type Page, type BrowserContext } from 'playwright';
import type { RawIssue, ScrapeResult, SyncError } from '../types/index.js';
import { createChildLogger } from '../utils/logger.js';
import { withRetry, isNetworkError } from '../utils/retry.js';
import { login, navigateToIssues } from './auth.js';
import { parseIssuesPage, getContainerCount } from './parser.js';
import {
  hasNextPage,
  goToNextPage,
  shouldContinuePagination,
  getMinDateFromIssues,
  createInitialPaginationState,
  updatePaginationState,
} from './pagination.js';

const log = createChildLogger('scraper');

export interface ScraperOptions {
  headless: boolean;
  email: string;
  password: string;
}

export class Scraper {
  private browser: Browser | null = null;
  private context: BrowserContext | null = null;
  private page: Page | null = null;
  private options: ScraperOptions;

  constructor(options: ScraperOptions) {
    this.options = options;
  }

  async initialize(): Promise<void> {
    log.info({ headless: this.options.headless }, 'Initializing browser');

    const launchArgs = ['--no-sandbox', '--disable-dev-shm-usage'];

    try {
      this.browser = await chromium.launch({
        headless: this.options.headless,
        args: launchArgs,
      });
    } catch (error) {
      log.error({ err: error, launchArgs }, 'Failed to launch browser');
      throw error;
    }

    this.context = await this.browser.newContext({
      locale: 'ja-JP',
      timezoneId: 'Asia/Tokyo',
    });

    this.page = await this.context.newPage();
    log.info('Browser initialized');
  }

  async close(): Promise<void> {
    if (this.page) {
      await this.page.close();
      this.page = null;
    }
    if (this.context) {
      await this.context.close();
      this.context = null;
    }
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
    }
    log.info('Browser closed');
  }

  private ensurePage(): Page {
    if (!this.page) {
      throw new Error('Browser not initialized. Call initialize() first.');
    }
    return this.page;
  }

  async login(): Promise<void> {
    const page = this.ensurePage();

    await withRetry(
      () => login(page, this.options.email, this.options.password),
      {
        maxAttempts: 3,
        baseDelayMs: 1000,
        shouldRetry: isNetworkError,
      }
    );
  }

  async scrapeAll(): Promise<ScrapeResult> {
    const page = this.ensurePage();
    const allIssues: RawIssue[] = [];
    const allErrors: SyncError[] = [];
    let paginationState = createInitialPaginationState();

    await withRetry(
      () => navigateToIssues(page),
      {
        maxAttempts: 3,
        baseDelayMs: 1000,
        shouldRetry: isNetworkError,
      }
    );

    const initialCount = await getContainerCount(page);
    if (initialCount === 0) {
      log.warn('No issue containers found on first page - possible site structure change');
      return {
        issues: [],
        pageCount: 1,
        parseErrorCount: 0,
        errors: [{
          step: 'scrape',
          message: 'No issue containers found - possible site structure change',
        }],
      };
    }

    while (true) {
      log.info({ page: paginationState.currentPage }, 'Scraping page');

      const { issues, errors } = await parseIssuesPage(page);
      allIssues.push(...issues);
      allErrors.push(...errors);

      const hasNext = await hasNextPage(page);
      const dates = issues.map((i) => i.date);
      const pageMinDate = getMinDateFromIssues(dates);

      paginationState = updatePaginationState(paginationState, hasNext, pageMinDate);

      const { shouldContinue, reason } = shouldContinuePagination(paginationState, pageMinDate);

      if (!shouldContinue) {
        log.info({ reason, page: paginationState.currentPage }, 'Stopping pagination');
        break;
      }

      await goToNextPage(page);
    }

    log.info({
      totalIssues: allIssues.length,
      totalPages: paginationState.currentPage,
      totalErrors: allErrors.length,
    }, 'Scraping complete');

    return {
      issues: allIssues,
      pageCount: paginationState.currentPage,
      parseErrorCount: allErrors.length,
      errors: allErrors,
    };
  }

  async takeScreenshot(path: string): Promise<void> {
    const page = this.ensurePage();
    await page.screenshot({ path, fullPage: true });
    log.info({ path }, 'Screenshot saved');
  }

  async saveHtml(path: string): Promise<void> {
    const page = this.ensurePage();
    const html = await page.content();
    const fs = await import('fs/promises');
    await fs.writeFile(path, html, 'utf-8');
    log.info({ path }, 'HTML saved');
  }

  getCurrentUrl(): string {
    return this.page?.url() || '';
  }
}

export async function scrape(options: ScraperOptions): Promise<ScrapeResult> {
  const scraper = new Scraper(options);

  try {
    await scraper.initialize();
    await scraper.login();
    return await scraper.scrapeAll();
  } finally {
    await scraper.close();
  }
}
