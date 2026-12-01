import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { scValToNative, type rpc } from '@stellar/stellar-sdk';

import { toJsonSafe } from '../common/serialize';
import { ENV, type Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { StellarService } from '../stellar/stellar.service';
import { decodeEvent, type CircleEvent } from './event-decoder';
import { EVENT_SOURCE, type EventSource } from './event-source';
import { projectEvent, type ChainCircleTerms, type LoadCircleFromChain } from './projector';

export interface IndexerStatus {
  enabled: boolean;
  contractId: string;
  lastLedger: number;
  latestLedger: number;
  eventsProcessed: number;
  lastRunAt: string | null;
  lastError: string | null;
}

export interface SyncResult {
  fetched: number;
  applied: number;
  /** True when the page was full, so more events may be waiting. */
  hasMore: boolean;
}

const MAX_BACKOFF_MS = 60_000;

/**
 * Polls Stellar RPC `getEvents` for the circle contract and projects each
 * event into Postgres.
 *
 * - The RPC cursor is persisted after every page, so restarts resume.
 * - Each event is applied in its own transaction that first inserts the raw
 *   `ChainEvent` row; a duplicate id means it was already applied, which
 *   makes replays and overlapping pages harmless.
 * - If the stored position falls outside RPC retention, the indexer restarts
 *   from the oldest retained ledger and backfills circle terms from contract
 *   state when needed.
 */
@Injectable()
export class IndexerService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(IndexerService.name);
  private timer: NodeJS.Timeout | undefined;
  private stopped = false;
  private inFlight: Promise<void> | null = null;

  readonly status: IndexerStatus;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
    @Inject(EVENT_SOURCE) private readonly source: EventSource,
    private readonly stellar: StellarService,
  ) {
    this.status = {
      enabled: env.INDEXER_ENABLED,
      contractId: env.CIRCLE_CONTRACT_ID,
      lastLedger: 0,
      latestLedger: 0,
      eventsProcessed: 0,
      lastRunAt: null,
      lastError: null,
    };
  }

  onApplicationBootstrap(): void {
    if (this.env.INDEXER_ENABLED) {
      this.logger.log(`Indexing ${this.env.CIRCLE_CONTRACT_ID} from ${this.env.STELLAR_RPC_URL}`);
      this.schedule(0);
    }
  }

  async onApplicationShutdown(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    await this.inFlight;
  }

  private schedule(delayMs: number, failures = 0): void {
    if (this.stopped) return;
    this.timer = setTimeout(() => {
      this.inFlight = this.loop(failures);
    }, delayMs);
  }

  private async loop(failures: number): Promise<void> {
    const interval = this.env.INDEXER_POLL_INTERVAL_MS;
    try {
      const result = await this.syncOnce();
      this.schedule(result.hasMore ? 0 : interval, 0);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.status.lastError = message;
      const backoff = Math.min(interval * 2 ** (failures + 1), MAX_BACKOFF_MS);
      this.logger.warn(`Sync failed (retrying in ${backoff}ms): ${message}`);
      this.schedule(backoff, failures + 1);
    }
  }

  /** Fetches and applies one page of events. Exposed for tests and scripts. */
  async syncOnce(): Promise<SyncResult> {
    const contractId = this.env.CIRCLE_CONTRACT_ID;
    const limit = this.env.INDEXER_PAGE_LIMIT;
    const filters: rpc.Api.EventFilter[] = [{ type: 'contract', contractIds: [contractId] }];
    const saved = await this.prisma.indexerCursor.findUnique({ where: { id: contractId } });

    let response: rpc.Api.GetEventsResponse;
    try {
      response = saved?.cursor
        ? await this.source.getEvents({ filters, cursor: saved.cursor, limit })
        : await this.source.getEvents({
            filters,
            startLedger: await this.startLedger(saved?.lastLedger),
            limit,
          });
    } catch (err) {
      if (!isRetentionError(err)) throw err;
      const startLedger = (await this.source.getHealth()).oldestLedger;
      this.logger.warn(
        `Stored position is outside RPC retention; restarting at ledger ${startLedger}`,
      );
      response = await this.source.getEvents({ filters, startLedger, limit });
    }

    let applied = 0;
    for (const event of response.events) {
      if (await this.apply(event)) applied += 1;
    }

    const hasMore = response.events.length >= limit;
    const lastLedger = hasMore
      ? (response.events.at(-1)?.ledger ?? saved?.lastLedger ?? 0)
      : response.latestLedger;
    await this.prisma.indexerCursor.upsert({
      where: { id: contractId },
      create: { id: contractId, cursor: response.cursor, lastLedger },
      update: { cursor: response.cursor, lastLedger },
    });

    this.status.lastLedger = lastLedger;
    this.status.latestLedger = response.latestLedger;
    this.status.eventsProcessed += applied;
    this.status.lastRunAt = new Date().toISOString();
    this.status.lastError = null;
    if (applied > 0) this.logger.log(`Applied ${applied} event(s) up to ledger ${lastLedger}`);

    return { fetched: response.events.length, applied, hasMore };
  }

  private async startLedger(lastLedger: number | undefined): Promise<number> {
    const health = await this.source.getHealth();
    let start = lastLedger
      ? lastLedger + 1
      : (this.env.INDEXER_START_LEDGER ?? health.oldestLedger);
    if (start < health.oldestLedger) {
      this.logger.warn(
        `Ledger ${start} is older than RPC retention; starting at ${health.oldestLedger}`,
      );
      start = health.oldestLedger;
    }
    return Math.min(start, health.latestLedger);
  }

  /** Applies one event. Returns false if it had already been applied. */
  private async apply(event: rpc.Api.EventResponse): Promise<boolean> {
    let decoded: CircleEvent | null = null;
    try {
      decoded = decodeEvent(event.topic, event.value);
    } catch (err) {
      // Keep the raw row so nothing is lost; a newer indexer can replay it.
      this.logger.error(`Could not decode event ${event.id}: ${String(err)}`);
    }

    const meta = {
      contractId: this.env.CIRCLE_CONTRACT_ID,
      eventId: event.id,
      ledger: event.ledger,
      closedAt: new Date(event.ledgerClosedAt),
      txHash: event.txHash,
    };

    return this.prisma.$transaction(
      async (tx) => {
        const inserted = await tx.chainEvent.createMany({
          data: [
            {
              id: event.id,
              contractId: meta.contractId,
              type: decoded?.type ?? 'unknown',
              ledger: event.ledger,
              ledgerClosedAt: meta.closedAt,
              txHash: event.txHash,
              topics: toJsonSafe(event.topic.map((t): unknown => scValToNative(t))) as object,
              value: toJsonSafe(scValToNative(event.value)) as object,
            },
          ],
          skipDuplicates: true,
        });
        if (inserted.count === 0) return false;
        if (decoded) await projectEvent(tx, decoded, meta, this.loadFromChain);
        return true;
      },
      { timeout: 30_000 },
    );
  }

  private readonly loadFromChain: LoadCircleFromChain = async (
    circleId,
  ): Promise<ChainCircleTerms | null> => {
    const circle = await this.stellar.readCircle(circleId);
    if (!circle) return null;
    return {
      admin: circle.admin,
      token: circle.token,
      contributionAmount: circle.contribution_amount,
      periodSecs: circle.period_secs,
      maxMembers: circle.max_members,
      collateralAmount: circle.collateral_amount,
      payoutOrder: Number(circle.payout_order),
      createdAt: circle.created_at,
    };
  };
}

/** RPC rejects cursors and start ledgers outside its retention window. */
export function isRetentionError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return /startLedger must be|ledger range|out of range|cursor/i.test(message);
}
