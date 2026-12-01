import { describe, expect, it } from 'vitest';

import { ALICE, BOB } from '../../test/fixtures/events';
import type { Circle, Contribution, Round } from '../generated/prisma/client';
import { isRetentionError } from '../indexer/indexer.service';
import { toCircleSummary, toRound } from './circles.mapper';

const dec = (v: string) => ({ toFixed: () => v }) as unknown as Circle['contributionAmount'];

const circle = {
  id: 1,
  contractId: 'C1',
  chainId: 12n,
  admin: ALICE,
  token: 'CTOKEN',
  contributionAmount: dec('100000000'),
  periodSecs: 300,
  maxMembers: 3,
  collateralAmount: dec('50000000'),
  payoutOrder: 'JOIN_ORDER',
  status: 'ACTIVE',
  currentRound: 1,
  memberCount: 3,
  createdAt: new Date('2026-12-01T00:00:00Z'),
  startedAt: new Date('2026-12-01T00:05:00Z'),
  closedAt: null,
  createdLedger: 1,
  createdTxHash: 'tx',
  updatedAt: new Date(),
} as unknown as Circle;

const round = (index: number, paidOut: boolean): Round => ({
  id: index,
  circleId: 1,
  index,
  recipient: index === 1 ? BOB : ALICE,
  deadline: new Date(`2026-12-01T00:1${index}:00Z`),
  paidOut,
  amountPaid: paidOut ? dec('300000000') : null,
  shortfall: paidOut ? dec('0') : null,
  paidOutAt: null,
  payoutTxHash: null,
});

describe('circle mappers', () => {
  it('serializes ids and amounts as strings and picks the current round', () => {
    const summary = toCircleSummary(
      { ...circle, rounds: [round(0, true), round(1, false)] },
      {
        contractId: 'C1',
        chainId: 12n,
        name: 'Lagos Ajo',
        description: null,
        updatedBy: ALICE,
        updatedAt: new Date(),
      },
    );
    expect(summary).toMatchObject({
      id: '12',
      name: 'Lagos Ajo',
      contributionAmount: '100000000',
      collateralAmount: '50000000',
      nextRecipient: BOB,
      nextDeadline: '2026-12-01T00:11:00.000Z',
    });
    expect(typeof summary.id).toBe('string');
  });

  it('has no next round unless active', () => {
    const summary = toCircleSummary({
      ...circle,
      status: 'COMPLETED',
      rounds: [round(1, false)],
    } as never);
    expect(summary.nextRecipient).toBeNull();
    expect(summary.name).toBeNull();
  });

  it('attaches only the matching round contributions', () => {
    const contributions = [
      {
        roundIndex: 0,
        member: ALICE,
        amount: dec('1'),
        onTime: true,
        txHash: 'a',
        createdAt: new Date(),
      },
      {
        roundIndex: 1,
        member: BOB,
        amount: dec('1'),
        onTime: false,
        txHash: 'b',
        createdAt: new Date(),
      },
    ] as unknown as Contribution[];
    const dto = toRound(round(1, false), contributions, []);
    expect(dto.contributions).toHaveLength(1);
    expect(dto.contributions[0]).toMatchObject({ member: BOB, onTime: false, amount: '1' });
    expect(dto.amountPaid).toBeNull();
  });
});

describe('isRetentionError', () => {
  it('recognises RPC range errors', () => {
    expect(
      isRetentionError(
        new Error('startLedger must be between the oldest ledger: 10 and the latest ledger: 20'),
      ),
    ).toBe(true);
    expect(isRetentionError(new Error('invalid cursor'))).toBe(true);
    expect(isRetentionError(new Error('socket hang up'))).toBe(false);
  });
});
