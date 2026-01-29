import { IncomingWebhook } from '@slack/webhook';
import type { SyncError } from '../types/index.js';
import { createChildLogger } from '../utils/logger.js';

const log = createChildLogger('notification');

export interface NotificationConfig {
  webhookUrl: string;
}

export interface FailureDetails {
  step: string;
  url?: string;
  errors: SyncError[];
  screenshotPath?: string;
  htmlPath?: string;
}

export class NotificationService {
  private webhook: IncomingWebhook;

  constructor(config: NotificationConfig) {
    this.webhook = new IncomingWebhook(config.webhookUrl);
  }

  async sendFailureNotification(details: FailureDetails): Promise<void> {
    const errorSummary = details.errors
      .map((e) => `• [${e.step}] ${e.message}`)
      .join('\n');

    try {
      await this.webhook.send({
        text: '🚨 Poppins→GCal Sync FAILED',
        blocks: [
          {
            type: 'header',
            text: {
              type: 'plain_text',
              text: '🚨 Poppins→GCal 同期失敗',
              emoji: true,
            },
          },
          {
            type: 'section',
            fields: [
              {
                type: 'mrkdwn',
                text: `*失敗ステップ*\n${details.step}`,
              },
              {
                type: 'mrkdwn',
                text: `*直前URL*\n${details.url || '不明'}`,
              },
            ],
          },
          {
            type: 'section',
            text: {
              type: 'mrkdwn',
              text: `*エラー詳細*\n${errorSummary || 'エラー詳細なし'}`,
            },
          },
          {
            type: 'context',
            elements: [
              {
                type: 'mrkdwn',
                text: `📁 証跡: ${details.screenshotPath || 'なし'} | ${details.htmlPath || 'なし'}`,
              },
            ],
          },
        ],
      });

      log.info('Failure notification sent to Slack');
    } catch (error) {
      log.error({ error }, 'Failed to send Slack notification');
      throw error;
    }
  }
}
