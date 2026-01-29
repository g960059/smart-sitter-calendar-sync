import type { Page, Locator } from 'playwright';
import type { RawIssue, SyncError } from '../types/index.js';
import { createChildLogger } from '../utils/logger.js';

const log = createChildLogger('scraper:parser');

const SELECTORS = {
  container: '.requested-item',
  issueLink: 'a[href^="/parent/issues/"]',
  sitterName: '.requested-sitter-name',
  itemName: '.requested-item-name',
  status: '.requested-item-status em',
} as const;

const ISSUE_ID_REGEX = /\/parent\/issues\/(\d+)/;

const VALIDATION_PATTERNS = {
  issueId: /^\d+$/,
  date: /^\d{4}年\d{2}月\d{2}日\(.\)$/,
  timeRange: /^\d{1,2}:\d{2}〜\d{1,2}:\d{2}/,
} as const;

interface ParseResult {
  issues: RawIssue[];
  errors: SyncError[];
}

async function extractIssueId(container: Locator): Promise<string | null> {
  const link = container.locator(SELECTORS.issueLink);
  const href = await link.getAttribute('href');
  if (!href) return null;

  const match = href.match(ISSUE_ID_REGEX);
  return match ? match[1] : null;
}

async function extractTextContent(locator: Locator): Promise<string> {
  const text = await locator.textContent();
  return text?.trim() || '';
}

function validateIssue(issue: RawIssue): string[] {
  const errors: string[] = [];

  if (!VALIDATION_PATTERNS.issueId.test(issue.issueId)) {
    errors.push(`Invalid issueId format: ${issue.issueId}`);
  }

  if (!VALIDATION_PATTERNS.date.test(issue.date)) {
    errors.push(`Invalid date format: ${issue.date}`);
  }

  if (!VALIDATION_PATTERNS.timeRange.test(issue.timeRange)) {
    errors.push(`Invalid timeRange format: ${issue.timeRange}`);
  }

  return errors;
}

async function parseContainer(container: Locator, index: number): Promise<RawIssue | SyncError> {
  try {
    const issueId = await extractIssueId(container);
    if (!issueId) {
      return {
        step: 'parse',
        message: `Failed to extract issueId from container at index ${index}`,
      };
    }

    const sitterName = await extractTextContent(container.locator(SELECTORS.sitterName));
    const itemNames = container.locator(SELECTORS.itemName);
    const date = await extractTextContent(itemNames.nth(0));
    const timeRange = await extractTextContent(itemNames.nth(1));
    const status = await extractTextContent(container.locator(SELECTORS.status));

    const issue: RawIssue = {
      issueId,
      sitterName,
      date,
      timeRange,
      status,
    };

    const validationErrors = validateIssue(issue);
    if (validationErrors.length > 0) {
      log.warn({ issueId, errors: validationErrors }, 'Validation warnings');
    }

    return issue;
  } catch (error) {
    return {
      step: 'parse',
      message: `Failed to parse container at index ${index}`,
      detail: error instanceof Error ? error.message : String(error),
    };
  }
}

export async function parseIssuesPage(page: Page): Promise<ParseResult> {
  const containers = page.locator(SELECTORS.container);
  const count = await containers.count();

  log.info({ count }, 'Found issue containers');

  if (count === 0) {
    return { issues: [], errors: [] };
  }

  const issues: RawIssue[] = [];
  const errors: SyncError[] = [];

  for (let i = 0; i < count; i++) {
    const result = await parseContainer(containers.nth(i), i);

    if ('step' in result) {
      errors.push(result);
    } else {
      issues.push(result);
    }
  }

  log.info({ parsed: issues.length, errors: errors.length }, 'Page parsing complete');

  return { issues, errors };
}

export async function getContainerCount(page: Page): Promise<number> {
  const containers = page.locator(SELECTORS.container);
  return containers.count();
}
