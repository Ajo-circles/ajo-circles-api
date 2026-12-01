import { Module } from '@nestjs/common';

import { CirclesModule } from '../circles/circles.module';
import { MeController, WalletsController } from './wallets.controller';
import { WalletsService } from './wallets.service';

@Module({
  imports: [CirclesModule],
  controllers: [WalletsController, MeController],
  providers: [WalletsService],
})
export class WalletsModule {}
