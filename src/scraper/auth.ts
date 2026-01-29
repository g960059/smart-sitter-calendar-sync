import type { Page } from 'playwright';
import { createChildLogger } from '../utils/logger.js';

const log = createChildLogger('scraper:auth');

const LOGIN_URL = 'https://smartsitter.jp/login';
const ISSUES_URL = 'https://smartsitter.jp/parent/issues';

export async function login(page: Page, email: string, password: string): Promise<void> {
  log.info('Navigating to login page');
  await page.goto(LOGIN_URL, { waitUntil: 'networkidle' });

  log.info('Filling login form');
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', password);

  log.info('Submitting login form');
  await page.click('button[type="submit"]');

  await page.waitForURL((url) => !url.pathname.includes('/login'), {
    timeout: 30000,
  });

  log.info('Login successful');
}

export async function navigateToIssues(page: Page): Promise<void> {
  log.info('Navigating to issues page');
  await page.goto(ISSUES_URL, { waitUntil: 'networkidle' });

  const currentUrl = page.url();
  if (currentUrl.includes('/login')) {
    throw new Error('Session expired or login required');
  }

  log.info('Successfully navigated to issues page');
}

export async function isLoggedIn(page: Page): Promise<boolean> {
  const currentUrl = page.url();
  return !currentUrl.includes('/login');
}
