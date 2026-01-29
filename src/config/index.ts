import { z } from 'zod';
import { config as dotenvConfig } from 'dotenv';
import { existsSync, readFileSync } from 'fs';
import path from 'path';

dotenvConfig();

const configSchema = z.object({
  smartsitter: z.object({
    email: z.string().email(),
    password: z.string().min(1),
  }),
  google: z.object({
    calendarId: z.string().min(1),
    serviceAccountKey: z.union([z.string(), z.record(z.unknown())]),
  }),
  notification: z.object({
    email: z.string().email(),
    smtp: z.object({
      host: z.string().min(1),
      port: z.number().int().positive(),
      user: z.string().min(1),
      pass: z.string().min(1),
    }),
  }),
  headless: z.boolean().default(true),
  logLevel: z.enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal']).default('info'),
});

export type Config = z.infer<typeof configSchema>;

function loadServiceAccountKey(value: string): string | Record<string, unknown> {
  if (value.startsWith('{')) {
    return JSON.parse(value);
  }

  const filePath = path.resolve(value);
  if (existsSync(filePath)) {
    return JSON.parse(readFileSync(filePath, 'utf-8'));
  }

  throw new Error(`Service account key file not found: ${filePath}`);
}

function getEnvOrThrow(key: string): string {
  const value = process.env[key];
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

function getEnvOrDefault(key: string, defaultValue: string): string {
  return process.env[key] || defaultValue;
}

export function loadConfig(): Config {
  const rawConfig = {
    smartsitter: {
      email: getEnvOrThrow('SMARTSITTER_EMAIL'),
      password: getEnvOrThrow('SMARTSITTER_PASSWORD'),
    },
    google: {
      calendarId: getEnvOrThrow('GOOGLE_CALENDAR_ID'),
      serviceAccountKey: loadServiceAccountKey(getEnvOrThrow('GOOGLE_SERVICE_ACCOUNT_KEY')),
    },
    notification: {
      email: getEnvOrThrow('NOTIFICATION_EMAIL'),
      smtp: {
        host: getEnvOrThrow('SMTP_HOST'),
        port: parseInt(getEnvOrDefault('SMTP_PORT', '587'), 10),
        user: getEnvOrThrow('SMTP_USER'),
        pass: getEnvOrThrow('SMTP_PASS'),
      },
    },
    headless: getEnvOrDefault('HEADLESS', 'true') === 'true',
    logLevel: getEnvOrDefault('LOG_LEVEL', 'info'),
  };

  return configSchema.parse(rawConfig);
}

let cachedConfig: Config | null = null;

export function getConfig(): Config {
  if (!cachedConfig) {
    cachedConfig = loadConfig();
  }
  return cachedConfig;
}

export function resetConfigCache(): void {
  cachedConfig = null;
}
