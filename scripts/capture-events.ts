/**
 * Saves the circle contract's raw testnet events as a test fixture.
 *
 *   pnpm tsx scripts/capture-events.ts [startLedger] > test/fixtures/testnet-events.json
 *
 * Reads CIRCLE_CONTRACT_ID / STELLAR_RPC_URL / INDEXER_START_LEDGER from .env.
 */
import 'dotenv/config';

import { rpc } from '@stellar/stellar-sdk';

async function main(): Promise<void> {
  const contractId = process.env.CIRCLE_CONTRACT_ID;
  if (!contractId) throw new Error('CIRCLE_CONTRACT_ID is not set');
  const server = new rpc.Server(
    process.env.STELLAR_RPC_URL ?? 'https://soroban-testnet.stellar.org',
  );
  const startLedger = Number(process.argv[2] ?? process.env.INDEXER_START_LEDGER);

  const events: rpc.Api.RawEventResponse[] = [];
  let page = await server._getEvents({
    filters: [{ type: 'contract', contractIds: [contractId] }],
    startLedger,
    limit: 200,
  });
  events.push(...page.events);
  while (page.events.length === 200) {
    page = await server._getEvents({
      filters: [{ type: 'contract', contractIds: [contractId] }],
      cursor: page.cursor,
      limit: 200,
    });
    events.push(...page.events);
  }
  process.stdout.write(
    `${JSON.stringify({ contractId, capturedAt: new Date().toISOString(), events }, null, 2)}\n`,
  );
}

void main();
