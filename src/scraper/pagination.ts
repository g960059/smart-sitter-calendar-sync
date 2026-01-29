import type { Page } from 'playwright';
import { createChildLogger } from '../utils/logger.js';
import { parseDate } from '../normalizer/index.js';
import { getSyncWindow } from '../utils/date.js';

const log = createChildLogger('scraper:pagination');

const NEXT_PAGE_SELECTOR = '.SS-pagination__next a[rel="next"]';
const MAX_PAGES = 20;
const CONSECUTIVE_OUT_OF_WINDOW_THRESHOLD = 2;

export interface PaginationState {
  currentPage: number;
  hasNextPage: boolean;
  consecutiveOutOfWindowPages: number;
}

export async function hasNextPage(page: Page): Promise<boolean> {
  const nextLink = page.locator(NEXT_PAGE_SELECTOR);
  return (await nextLink.count()) > 0;
}

export async function goToNextPage(page: Page): Promise<void> {
  const nextLink = page.locator(NEXT_PAGE_SELECTOR);
  await nextLink.first().click();
  await page.waitForLoadState('domcontentloaded');
}

export function shouldContinuePagination(
  state: PaginationState,
  pageMinDate: Date | null
): { shouldContinue: boolean; reason: string } {
  if (!state.hasNextPage) {
    return { shouldContinue: false, reason: 'No next page link found' };
  }

  if (state.currentPage >= MAX_PAGES) {
    return { shouldContinue: false, reason: `Reached max pages limit (${MAX_PAGES})` };
  }

  const syncWindow = getSyncWindow();

  if (pageMinDate && pageMinDate > syncWindow.end) {
    const newConsecutive = state.consecutiveOutOfWindowPages + 1;
    if (newConsecutive >= CONSECUTIVE_OUT_OF_WINDOW_THRESHOLD) {
      return {
        shouldContinue: false,
        reason: `${CONSECUTIVE_OUT_OF_WINDOW_THRESHOLD} consecutive pages outside sync window`,
      };
    }
  }

  return { shouldContinue: true, reason: '' };
}

export function getMinDateFromIssues(dates: string[]): Date | null {
  let minDate: Date | null = null;

  for (const dateStr of dates) {
    const parsed = parseDate(dateStr);
    if (parsed && (!minDate || parsed < minDate)) {
      minDate = parsed;
    }
  }

  return minDate;
}

export function createInitialPaginationState(): PaginationState {
  return {
    currentPage: 1,
    hasNextPage: false,
    consecutiveOutOfWindowPages: 0,
  };
}

export function updatePaginationState(
  state: PaginationState,
  hasNext: boolean,
  pageMinDate: Date | null
): PaginationState {
  const syncWindow = getSyncWindow();
  const isOutOfWindow = pageMinDate !== null && pageMinDate > syncWindow.end;

  return {
    currentPage: state.currentPage + 1,
    hasNextPage: hasNext,
    consecutiveOutOfWindowPages: isOutOfWindow ? state.consecutiveOutOfWindowPages + 1 : 0,
  };
}
