#!/usr/bin/env node
import { Command } from 'commander';
import { runSync } from './sync.js';
import { logger } from './utils/logger.js';

const program = new Command();

program
  .name('poppins-sync')
  .description('Sync Poppins (smartsitter) appointments to Google Calendar')
  .version('1.0.0');

program
  .option('-d, --dry-run', 'Run without making changes to Google Calendar', false)
  .option('-f, --force', 'Force sync even if no changes detected', false)
  .option('-v, --verbose', 'Enable verbose logging', false)
  .action(async (options) => {
    if (options.verbose) {
      process.env.LOG_LEVEL = 'debug';
    }

    logger.info({ options }, 'Starting Poppins→GCal sync');

    try {
      const result = await runSync({
        dryRun: options.dryRun,
        force: options.force,
        verbose: options.verbose,
      });

      if (result.errors.length > 0) {
        logger.warn({ errorCount: result.errors.length }, 'Sync completed with errors');
        process.exit(1);
      }

      logger.info({
        created: result.created,
        updated: result.updated,
        deleted: result.deleted,
        skipped: result.skipped,
        durationMs: result.durationMs,
      }, 'Sync completed successfully');

      process.exit(0);
    } catch (error) {
      logger.fatal({ error }, 'Unexpected error');
      process.exit(1);
    }
  });

program.parse();
