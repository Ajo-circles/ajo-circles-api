import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';

import { ENV, type Env } from '../config/env';
import { IndexerService } from '../indexer/indexer.service';
import { PrismaService } from '../prisma/prisma.service';

/** Ledgers (~5s each) the indexer may trail before health reports degraded. */
export const MAX_HEALTHY_LAG = 120;

class IndexerHealthDto {
  @ApiProperty() enabled!: boolean;
  @ApiProperty() contractId!: string;
  @ApiProperty() lastLedger!: number;
  @ApiProperty() latestLedger!: number;
  @ApiProperty() lagLedgers!: number;
  @ApiProperty() eventsProcessed!: number;
  @ApiProperty({ nullable: true, type: String }) lastRunAt!: string | null;
  @ApiProperty({ nullable: true, type: String }) lastError!: string | null;
}

class HealthDto {
  @ApiProperty({ enum: ['ok', 'degraded'] }) status!: 'ok' | 'degraded';
  @ApiProperty() database!: 'up' | 'down';
  @ApiProperty() network!: string;
  @ApiProperty({ type: IndexerHealthDto }) indexer!: IndexerHealthDto;
  @ApiProperty() uptimeSecs!: number;
}

@ApiTags('health')
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly indexer: IndexerService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Liveness, database and indexer status' })
  @ApiOkResponse({ type: HealthDto })
  async health(): Promise<HealthDto> {
    const dbUp = await this.prisma.isHealthy();
    const s = this.indexer.status;
    const lag = Math.max(0, s.latestLedger - s.lastLedger);
    const indexerOk =
      !s.enabled || (s.lastError === null && s.lastRunAt !== null && lag <= MAX_HEALTHY_LAG);
    const body: HealthDto = {
      status: dbUp && indexerOk ? 'ok' : 'degraded',
      database: dbUp ? 'up' : 'down',
      network: this.env.STELLAR_NETWORK,
      indexer: { ...s, lagLedgers: lag },
      uptimeSecs: Math.round(process.uptime()),
    };
    if (!dbUp) throw new ServiceUnavailableException(body);
    return body;
  }
}
