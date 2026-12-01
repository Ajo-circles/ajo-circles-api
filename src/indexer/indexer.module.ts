import { Module } from '@nestjs/common';

import { StellarService } from '../stellar/stellar.service';
import { EVENT_SOURCE } from './event-source';
import { IndexerService } from './indexer.service';

@Module({
  providers: [
    IndexerService,
    {
      provide: EVENT_SOURCE,
      useFactory: (stellar: StellarService) => stellar.server,
      inject: [StellarService],
    },
  ],
  exports: [IndexerService],
})
export class IndexerModule {}
