import { Contract, type rpc, xdr } from '@stellar/stellar-sdk';

import raw from './testnet-events.json';

/** Real events emitted by the testnet deployment (see scripts/capture-events.ts). */
export const FIXTURE_CONTRACT_ID: string = raw.contractId;

export const ALICE = 'GDQ3KGAULUTGZRSOSXE4QKDAZX55X3UN6BGSZDUZANYFWS4FGHVMCQKR';
export const BOB = 'GDEISZ4NJ6LPBO7TENLJ6FRZLCXWEN7SAEUSRWPTXCMRU7UAVXPLVUB4';
export const CAROL = 'GC2CQGGAYZ56S4A7PGVEP2I3GMAGO55YNGWRUXCJTAPO6XDLIXEZ45Z2';

export function fixtureEvents(): rpc.Api.EventResponse[] {
  return raw.events.map((e) => ({
    id: e.id,
    type: e.type as rpc.Api.EventType,
    ledger: e.ledger,
    ledgerClosedAt: e.ledgerClosedAt,
    transactionIndex: e.transactionIndex,
    operationIndex: e.operationIndex,
    txHash: e.txHash,
    contractId: new Contract(e.contractId),
    topic: e.topic.map((t) => xdr.ScVal.fromXDR(t, 'base64')),
    value: xdr.ScVal.fromXDR(e.value, 'base64'),
  }));
}
