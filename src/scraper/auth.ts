import type { Locator, Page } from 'playwright';
import { createChildLogger } from '../utils/logger.js';

const log = createChildLogger('scraper:auth');

const LOGIN_URL = 'https://smartsitter.jp/users/sign_in';
const ISSUES_URL = 'https://smartsitter.jp/parent/issues';
const DIAGNOSTIC_TEXT_LIMIT = 200;

function truncate(text: string, limit: number = DIAGNOSTIC_TEXT_LIMIT): string {
  if (text.length <= limit) {
    return text;
  }
  return `${text.slice(0, limit)}…`;
}

async function collectLoginDiagnostics(page: Page): Promise<{
  url: string;
  title?: string;
  errorMessage?: string;
  hasRecaptcha?: boolean;
  hasCloudflare?: boolean;
  hasAccessDeniedText?: boolean;
}> {
  const diagnostics: {
    url: string;
    title?: string;
    errorMessage?: string;
    hasRecaptcha?: boolean;
    hasCloudflare?: boolean;
    hasAccessDeniedText?: boolean;
  } = {
    url: page.url(),
  };

  try {
    diagnostics.title = await page.title();
  } catch {
    // ignore diagnostics failures
  }

  try {
    const errorLocator = page.locator('.alert, .error, .flash, .notice');
    if (await errorLocator.count()) {
      const text = (await errorLocator.first().innerText()).trim();
      if (text) {
        diagnostics.errorMessage = truncate(text);
      }
    }
  } catch {
    // ignore diagnostics failures
  }

  try {
    const content = await page.content();
    const lowered = content.toLowerCase();
    diagnostics.hasRecaptcha = lowered.includes('recaptcha') || lowered.includes('g-recaptcha');
    diagnostics.hasCloudflare = lowered.includes('cloudflare') || lowered.includes('cf-ray');
    diagnostics.hasAccessDeniedText =
      lowered.includes('access denied') ||
      lowered.includes('forbidden') ||
      content.includes('アクセスが拒否') ||
      content.includes('アクセスできません');
  } catch {
    // ignore diagnostics failures
  }

  return diagnostics;
}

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
    const inputElement = element as { value: string; dispatchEvent: (event: Event) => boolean };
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
  log.debug(
    {
      emailFilled: Boolean(emailValue),
      emailLength: emailValue.length,
      passwordFilled: Boolean(passwordValue),
      passwordLength: passwordValue.length,
    },
    'Login form values after fill'
  );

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
    log.debug(
      {
        status: loginResponse.status(),
        url: loginResponse.url(),
        location: loginResponse.headers()['location'],
      },
      'Login response received'
    );
    const location = loginResponse.headers()['location'] ?? null;
    if (location) {
      try {
        await page.goto(location, { waitUntil: 'domcontentloaded', timeout: 15000 });
      } catch (error) {
        log.warn({ error }, 'Redirect navigation after login failed');
      }
    }
  } else {
    log.warn('Login response not captured');
  }

  log.info('Validating login by navigating to issues page');
  await page.goto(ISSUES_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  const currentUrl = page.url();
  if (currentUrl.includes('/login') || currentUrl.includes('/sign_in')) {
    const diagnostics = await collectLoginDiagnostics(page);
    log.warn({ diagnostics }, 'Login validation failed');
    const extra =
      diagnostics.errorMessage ||
      diagnostics.title ||
      (diagnostics.hasRecaptcha ? 'recaptcha detected' : undefined) ||
      (diagnostics.hasCloudflare ? 'cloudflare detected' : undefined) ||
      (diagnostics.hasAccessDeniedText ? 'access denied detected' : undefined);
    throw new Error(`Login failed: redirected to login page${extra ? ` (${extra})` : ''}`);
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
