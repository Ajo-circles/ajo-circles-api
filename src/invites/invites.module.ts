import { Module } from '@nestjs/common';

import { CirclesModule } from '../circles/circles.module';
import { InvitesController } from './invites.controller';
import { InvitesService } from './invites.service';

@Module({
  imports: [CirclesModule],
  controllers: [InvitesController],
  providers: [InvitesService],
})
export class InvitesModule {}
