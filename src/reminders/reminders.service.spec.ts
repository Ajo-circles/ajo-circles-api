import { describe, expect, it, vi } from 'vitest';

import { ALICE, BOB, CAROL } from '../../test/fixtures/events';
import { testEnv } from '../../test/helpers/env';
import type { PrismaService } from '../prisma/prisma.service';
import { MailerService } from './mailer.service';
import { formatAmount, formatDuration, RemindersService } from './reminders.service';

const NOW = new Date('2026-12-01T12:00:00Z');

describe('formatting', () => {
  it('formats 7-decimal amounts', () => {
    expect(formatAmount('100000000')).toBe('10');
    expect(formatAmount('12345678')).toBe('1.2345678');
    expect(formatAmount('5000000')).toBe('0.5');
    expect(formatAmount('0')).toBe('0');
  });

  it('formats durations', () => {
    expect(formatDuration(30_000)).toBe('1 minute');
    expect(formatDuration(45 * 60_000)).toBe('45 minutes');
    expect(formatDuration(3 * 3_600_000)).toBe('3 hours');
  });
});

describe('RemindersService.runOnce', () => {
  function setup() {
    const env = testEnv({ REMINDER_LEAD_HOURS: '24' });
    const sentLog = new Set<string>();
    const circle = {
      id: 10,
      chainId: 4n,
      contractId: env.CIRCLE_CONTRACT_ID,
      currentRound: 1,
      maxMembers: 3,
      contributionAmount: { toFixed: () => '100000000' },
      members: [{ address: ALICE }, { address: BOB }, { address: CAROL }],
      contributions: [
        { roundIndex: 0, member: BOB },
        { roundIndex: 1, member: ALICE },
      ],
    };
    const prisma = {
      round: {
        findMany: vi.fn(async () => [
          { index: 1, deadline: new Date(NOW.getTime() + 2 * 3_600_000), circle },
          // Stale row for a round that is no longer current: must be skipped.
          { index: 0, deadline: new Date(NOW.getTime() + 3_600_000), circle },
        ]),
      },
      wallet: {
        findMany: vi.fn(async ({ where }: { where: { address: { in: string[] } } }) =>
          [
            { address: BOB, email: 'bob@example.com' },
            { address: CAROL, email: 'carol@example.com' },
          ].filter((w) => where.address.in.includes(w.address)),
        ),
      },
      circleMetadata: { findUnique: vi.fn(async () => ({ name: 'Market Ajo' })) },
      reminderLog: {
        createMany: vi.fn(async ({ data }: { data: { member: string; roundIndex: number }[] }) => {
          const key = `${data[0]!.roundIndex}:${data[0]!.member}`;
          if (sentLog.has(key)) return { count: 0 };
          sentLog.add(key);
          return { count: 1 };
        }),
        deleteMany: vi.fn(async () => ({ count: 1 })),
      },
    } as unknown as PrismaService;
    const mailer = new MailerService(env);
    return { service: new RemindersService(prisma, mailer, env), mailer, prisma };
  }

  it('emails members who have not paid the current round, once', async () => {
    const { service, mailer } = setup();
    expect(await service.runOnce(NOW)).toBe(2);
    expect(mailer.outbox.map((m) => m.to).sort()).toEqual(['bob@example.com', 'carol@example.com']);
    const first = mailer.outbox[0]!;
    expect(first.subject).toBe('Market Ajo: your contribution is due in 2 hours');
    expect(first.text).toContain('Round 2 of 3');
    expect(first.text).toContain('Your contribution: 10.');
    expect(first.text).toContain('http://localhost:3000/circles/4');

    // Second run: already reminded.
    expect(await service.runOnce(NOW)).toBe(0);
  });

  it('releases the claim when sending fails so the next run retries', async () => {
    const { service, mailer, prisma } = setup();
    vi.spyOn(mailer, 'send').mockRejectedValue(new Error('smtp down'));
    expect(await service.runOnce(NOW)).toBe(0);
    expect(prisma.reminderLog.deleteMany).toHaveBeenCalledTimes(2);
  });
});
