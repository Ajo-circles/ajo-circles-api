import { Inject, Injectable, Logger } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';

import { ENV, type Env } from '../config/env';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

/**
 * Sends email over SMTP, or logs it when `MAIL_TRANSPORT=log` (the default
 * in development). Logged messages are also kept in `outbox` for tests.
 */
@Injectable()
export class MailerService {
  private readonly logger = new Logger('Mailer');
  private readonly transport: Transporter | null;
  readonly outbox: MailMessage[] = [];

  constructor(@Inject(ENV) private readonly env: Env) {
    this.transport =
      env.MAIL_TRANSPORT === 'smtp' && env.SMTP_URL ? createTransport(env.SMTP_URL) : null;
  }

  async send(message: MailMessage): Promise<void> {
    if (!this.transport) {
      this.outbox.push(message);
      if (this.outbox.length > 100) this.outbox.shift();
      this.logger.log(`[dev] to=${message.to} subject="${message.subject}"\n${message.text}`);
      return;
    }
    await this.transport.sendMail({ from: this.env.MAIL_FROM, ...message });
  }
}
