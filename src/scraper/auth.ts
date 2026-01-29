import type { Page } from 'playwright';
import { createChildLogger } from '../utils/logger.js';

const log = createChildLogger('scraper:auth');

const LOGIN_URL = 'https://smartsitter.jp/users/sign_in';
const ISSUES_URL = 'https://smartsitter.jp/parent/issues';

export async function login(page: Page, email: string, password: string): Promise<void> {
  log.info('Navigating to login page');
  await page.goto(LOGIN_URL, { waitUntil: 'networkidle' });

  log.info('Waiting for login form');
  await page.waitForSelector('#user_email', { state: 'visible', timeout: 10000 });
  await page.waitForSelector('#user_password', { state: 'visible', timeout: 10000 });

  log.info('Filling login form');
  await page.fill('#user_email', email);
  await page.fill('#user_password', password);

  log.info('Submitting login form');
  await page.click('button.login-form-submit');

  log.info('Waiting for navigation after login');
  await page.waitForURL((url) => !url.pathname.includes('/sign_in') && !url.pathname.includes('/login'), {
    timeout: 30000,
  });

  log.info('Login successful');
}

export async function navigateToIssues(page: Page): Promise<void> {
  log.info('Navigating to issues page');
  await page.goto(ISSUES_URL, { waitUntil: 'networkidle' });

  const currentUrl = page.url();
  if (currentUrl.includes('/login') || currentUrl.includes('/sign_in')) {
    throw new Error('Session expired or login required');
  }

  log.info('Successfully navigated to issues page');
}

export async function isLoggedIn(page: Page): Promise<boolean> {
  const currentUrl = page.url();
  return !currentUrl.includes('/login') && !currentUrl.includes('/sign_in');
}
