import nodemailer from 'nodemailer';
import type { SyncError } from '../types/index.js';
import { createChildLogger } from '../utils/logger.js';

const log = createChildLogger('notification');

export interface NotificationConfig {
  to: string;
  smtp: {
    host: string;
    port: number;
    user: string;
    pass: string;
  };
}

export interface FailureDetails {
  step: string;
  url?: string;
  errors: SyncError[];
  screenshotPath?: string;
  htmlPath?: string;
}

export class NotificationService {
  private transporter: nodemailer.Transporter;
  private config: NotificationConfig;

  constructor(config: NotificationConfig) {
    this.config = config;
    this.transporter = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.port === 465,
      auth: {
        user: config.smtp.user,
        pass: config.smtp.pass,
      },
    });
  }

  async sendFailureNotification(details: FailureDetails): Promise<void> {
    const subject = '[Poppins→GCal Sync] FAILED';

    const errorSummary = details.errors
      .map((e) => `- [${e.step}] ${e.message}${e.detail ? `: ${e.detail}` : ''}`)
      .join('\n');

    const body = `
Poppins→GCal 同期処理が失敗しました。

■ 失敗ステップ
${details.step}

■ 直前URL
${details.url || '不明'}

■ エラー要約
${errorSummary || 'エラー詳細なし'}

■ 証跡
${details.screenshotPath ? `スクリーンショット: ${details.screenshotPath}` : 'スクリーンショットなし'}
${details.htmlPath ? `HTML: ${details.htmlPath}` : 'HTMLなし'}

---
このメールは自動送信されています。
    `.trim();

    try {
      await this.transporter.sendMail({
        from: this.config.smtp.user,
        to: this.config.to,
        subject,
        text: body,
      });

      log.info({ to: this.config.to }, 'Failure notification sent');
    } catch (error) {
      log.error({ error }, 'Failed to send notification email');
      throw error;
    }
  }

  async verify(): Promise<boolean> {
    try {
      await this.transporter.verify();
      log.info('SMTP connection verified');
      return true;
    } catch (error) {
      log.error({ error }, 'SMTP verification failed');
      return false;
    }
  }
}
