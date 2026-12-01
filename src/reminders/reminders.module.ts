import { Module } from '@nestjs/common';

import { MailerService } from './mailer.service';
import { RemindersService } from './reminders.service';

@Module({
  providers: [RemindersService, MailerService],
  exports: [RemindersService, MailerService],
})
export class RemindersModule {}
