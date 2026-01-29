import type { Locator, Page } from 'playwright';
import { createChildLogger } from '../utils/logger.js';

const log = createChildLogger('scraper:auth');

const LOGIN_URL = 'https://smartsitter.jp/users/sign_in';
const ISSUES_URL = 'https://smartsitter.jp/parent/issues';

async function fillInput(input: Locator, value: string): Promise<void> {
  await input.click();
  await input.fill('');
  await input.type(value, { delay: 20 });
  await input.blur();
}

async function ensureInputValue(input: Locator, value: string): Promise<string> {
  let currentValue = await input.inputValue();
  if (currentValue) {
    return currentValue;
  }

  await input.evaluate((element, nextValue) => {
    const inputElement = element as HTMLInputElement;
    inputElement.value = String(nextValue);
    inputElement.dispatchEvent(new Event('input', { bubbles: true }));
    inputElement.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);

  currentValue = await input.inputValue();
  return currentValue;
}

export async function login(page: Page, email: string, password: string): Promise<void> {
  log.info('Navigating to login page');
  try {
    await page.goto(LOGIN_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  } catch (error) {
    log.warn({ error }, 'Login page navigation timed out');
  }

  log.info('Waiting for login form');
  await page.waitForSelector('#user_email', { state: 'visible', timeout: 10000 });
  await page.waitForSelector('#user_password', { state: 'visible', timeout: 10000 });

  log.info('Filling login form');
  const emailInput = page.locator('#user_email');
  const passwordInput = page.locator('#user_password');
  await fillInput(emailInput, email);
  await fillInput(passwordInput, password);

  const emailValue = (await ensureInputValue(emailInput, email)).trim();
  const passwordValue = await ensureInputValue(passwordInput, password);

  if (!emailValue || !passwordValue) {
    throw new Error('Login form inputs not filled');
  }

  log.info('Submitting login form');
  const loginResponsePromise = page.waitForResponse(
    (response) =>
      response.url().includes('/users/sign_in') &&
      response.request().method() === 'POST',
    { timeout: 15000 }
  );
  await page.click('button.login-form-submit');
  const loginResponse = await loginResponsePromise.catch(() => null);
  if (loginResponse) {
    const location = loginResponse.headers()['location'] ?? null;
    if (location) {
      try {
        await page.goto(location, { waitUntil: 'domcontentloaded', timeout: 15000 });
      } catch (error) {
        log.warn({ error }, 'Redirect navigation after login failed');
      }
    }
  }

  log.info('Validating login by navigating to issues page');
  await page.goto(ISSUES_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  const currentUrl = page.url();
  if (currentUrl.includes('/login') || currentUrl.includes('/sign_in')) {
    throw new Error('Login failed: redirected to login page');
  }

  log.info('Login successful');
}

export async function navigateToIssues(page: Page): Promise<void> {
  log.info('Navigating to issues page');
  await page.goto(ISSUES_URL, { waitUntil: 'domcontentloaded' });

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
