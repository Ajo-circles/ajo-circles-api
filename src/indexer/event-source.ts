import type { rpc } from '@stellar/stellar-sdk';

/** The slice of Stellar RPC the indexer needs. Swapped for a fake in tests. */
export interface EventSource {
  getEvents(request: rpc.Api.GetEventsRequest): Promise<rpc.Api.GetEventsResponse>;
  getHealth(): Promise<{ latestLedger: number; oldestLedger: number }>;
}

export const EVENT_SOURCE = Symbol('EVENT_SOURCE');
