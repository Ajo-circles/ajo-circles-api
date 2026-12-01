import { nativeToScVal, xdr } from '@stellar/stellar-sdk';
import { describe, expect, it } from 'vitest';

import { ALICE, BOB, CAROL, fixtureEvents } from '../../test/fixtures/events';
import { decodeEvent, EventDecodeError } from './event-decoder';

const sym = (s: string) => nativeToScVal(s, { type: 'symbol' });
const u64 = (n: bigint) => nativeToScVal(n, { type: 'u64' });

describe('decodeEvent', () => {
  const events = fixtureEvents();

  it('decodes every real testnet event', () => {
    const decoded = events.map((e) => decodeEvent(e.topic, e.value));
    expect(decoded.every((d) => d !== null)).toBe(true);
    const types = decoded.map((d) => d?.type);
    expect(types.filter((t) => t === 'circle_created')).toHaveLength(2);
    expect(types.filter((t) => t === 'joined')).toHaveLength(6);
    expect(types.filter((t) => t === 'started')).toHaveLength(2);
    expect(types.filter((t) => t === 'contributed')).toHaveLength(12);
    expect(types.filter((t) => t === 'paid_out')).toHaveLength(4);
    expect(types.filter((t) => t === 'closed')).toHaveLength(1);
  });

  it('decodes circle_created terms', () => {
    const first = events[0];
    expect(first).toBeDefined();
    const created = decodeEvent(first!.topic, first!.value);
    expect(created).toEqual({
      type: 'circle_created',
      circleId: 1n,
      admin: ALICE,
      token: 'CAATWVLVLRNQDVKTFACR53QRMF2A7A5DV2RPWCEQSBKN5LRUIINCCV5A',
      contributionAmount: 100_000_000n,
      periodSecs: 300n,
      maxMembers: 3,
      collateralAmount: 50_000_000n,
      payoutOrder: 0,
    });
  });

  it('decodes started with the payout queue', () => {
    const started = events
      .map((e) => decodeEvent(e.topic, e.value))
      .find((d) => d?.type === 'started');
    expect(started).toMatchObject({
      type: 'started',
      circleId: 1n,
      payoutQueue: [ALICE, BOB, CAROL],
    });
  });

  it('decodes paid_out including the next deadline', () => {
    const paid = events
      .map((e) => decodeEvent(e.topic, e.value))
      .find((d) => d?.type === 'paid_out');
    expect(paid).toMatchObject({
      type: 'paid_out',
      round: 0,
      recipient: ALICE,
      amount: 300_000_000n,
      shortfall: 0n,
    });
    expect(paid?.type === 'paid_out' && paid.nextDeadline > 0n).toBe(true);
  });

  it('decodes a synthetic defaulted event', () => {
    const value = nativeToScVal(
      { covered: 5n, member: BOB, round: 2, shortfall: 1n },
      {
        type: {
          covered: ['symbol', 'i128'],
          member: ['symbol', 'address'],
          round: ['symbol', 'u32'],
          shortfall: ['symbol', 'i128'],
        },
      },
    );
    expect(decodeEvent([sym('defaulted'), u64(7n)], value)).toEqual({
      type: 'defaulted',
      circleId: 7n,
      round: 2,
      member: BOB,
      covered: 5n,
      shortfall: 1n,
    });
  });

  it('decodes exited and upgraded events', () => {
    const exited = nativeToScVal(
      { member: CAROL, member_count: 1, refunded: 9n },
      {
        type: {
          member: ['symbol', 'address'],
          member_count: ['symbol', 'u32'],
          refunded: ['symbol', 'i128'],
        },
      },
    );
    expect(decodeEvent([sym('exited'), u64(3n)], exited)).toEqual({
      type: 'exited',
      circleId: 3n,
      member: CAROL,
      refunded: 9n,
      memberCount: 1,
    });

    const hash = Buffer.alloc(32, 0xab);
    const upgraded = nativeToScVal(
      { wasm_hash: hash },
      { type: { wasm_hash: ['symbol', 'bytes'] } },
    );
    expect(decodeEvent([sym('upgraded')], upgraded)).toEqual({
      type: 'upgraded',
      wasmHash: 'ab'.repeat(32),
    });
  });

  it('ignores unknown events and empty topics', () => {
    expect(decodeEvent([sym('something_new'), u64(1n)], xdr.ScVal.scvVoid())).toBeNull();
    expect(decodeEvent([], xdr.ScVal.scvVoid())).toBeNull();
  });

  it('rejects known events with missing or mistyped fields', () => {
    const bad = nativeToScVal({ member: BOB }, { type: { member: ['symbol', 'address'] } });
    expect(() => decodeEvent([sym('joined'), u64(1n)], bad)).toThrow(EventDecodeError);
    const wrongType = nativeToScVal(
      { member: BOB, collateral: 'lots', member_count: 1 },
      {
        type: {
          member: ['symbol', 'address'],
          collateral: ['symbol', 'string'],
          member_count: ['symbol', 'u32'],
        },
      },
    );
    expect(() => decodeEvent([sym('joined'), u64(1n)], wrongType)).toThrow(/not an integer/);
    expect(() => decodeEvent([sym('closed')], xdr.ScVal.scvVoid())).toThrow(/circle_id/);
  });
});
