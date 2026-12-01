/**
 * Demo data for local development: two named circles with members, rounds,
 * contributions and a default, so the web app has something to show before
 * you create circles on testnet.
 *
 *   pnpm db:seed
 *
 * Seed circles use ids from 900001 so they never collide with real on-chain
 * circles (which count up from 1). Re-running is a no-op.
 */
import 'dotenv/config';

import { PrismaPg } from '@prisma/adapter-pg';
import { Keypair } from '@stellar/stellar-sdk';

import { PrismaClient } from '../src/generated/prisma/client';

const SEED_FIRST_ID = 900_001n;
const UNIT = 10_000_000n;
const HOUR = 3_600_000;

async function main(): Promise<void> {
  const contractId = process.env.CIRCLE_CONTRACT_ID;
  const token =
    process.env.TUSDC_CONTRACT_ID ?? 'CAATWVLVLRNQDVKTFACR53QRMF2A7A5DV2RPWCEQSBKN5LRUIINCCV5A';
  if (!contractId || !process.env.DATABASE_URL) {
    throw new Error('Set DATABASE_URL and CIRCLE_CONTRACT_ID (copy .env.example to .env)');
  }
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });

  try {
    const existing = await prisma.circle.findUnique({
      where: { contractId_chainId: { contractId, chainId: SEED_FIRST_ID } },
    });
    if (existing) {
      console.warn('Seed data already present; nothing to do.');
      return;
    }

    // Deterministic demo addresses so links in docs stay stable.
    const members = ['ada', 'bayo', 'chioma', 'dami'].map((name) =>
      Keypair.fromRawEd25519Seed(Buffer.alloc(32, name)).publicKey(),
    );
    const [ada, bayo, chioma, dami] = members as [string, string, string, string];
    const now = Date.now();
    const week = 7 * 24 * HOUR;

    // 1. Active weekly circle in round 2 of 4; Dami missed round 1.
    const startedAt = new Date(now - 1.5 * week);
    const active = await prisma.circle.create({
      data: {
        contractId,
        chainId: SEED_FIRST_ID,
        admin: ada,
        token,
        contributionAmount: (50n * UNIT).toString(),
        collateralAmount: (50n * UNIT).toString(),
        periodSecs: week / 1000,
        maxMembers: 4,
        memberCount: 4,
        payoutOrder: 'JOIN_ORDER',
        status: 'ACTIVE',
        currentRound: 1,
        createdAt: new Date(startedAt.getTime() - 2 * 24 * HOUR),
        startedAt,
        createdLedger: 1,
        createdTxHash: 'seed',
      },
    });
    await prisma.circleMetadata.create({
      data: {
        contractId,
        chainId: SEED_FIRST_ID,
        name: 'Balogun Market Traders',
        description: 'Weekly ajo for stall owners on row C. 50 USDC every Friday.',
        updatedBy: ada,
      },
    });
    await prisma.member.createMany({
      data: members.map((address, i) => ({
        circleId: active.id,
        address,
        joinIndex: i,
        payoutRound: i,
        collateralLocked: (50n * UNIT).toString(),
        collateralRemaining: (address === dami ? 0n : 50n * UNIT).toString(),
        defaulted: address === dami,
        receivedPayout: i === 0,
        joinedAt: new Date(startedAt.getTime() - (4 - i) * HOUR),
      })),
    });
    await prisma.round.createMany({
      data: members.map((recipient, index) => ({
        circleId: active.id,
        index,
        recipient,
        deadline: new Date(startedAt.getTime() + (index + 1) * week),
        paidOut: index === 0,
        amountPaid: index === 0 ? (200n * UNIT).toString() : null,
        shortfall: index === 0 ? '0' : null,
        paidOutAt: index === 0 ? new Date(startedAt.getTime() + week + HOUR) : null,
        payoutTxHash: index === 0 ? 'seed' : null,
      })),
    });
    await prisma.contribution.createMany({
      data: [
        ...[ada, bayo, chioma].map((member, i) => ({
          circleId: active.id,
          roundIndex: 0,
          member,
          amount: (50n * UNIT).toString(),
          onTime: member !== chioma,
          ledger: 1,
          txHash: 'seed',
          createdAt: new Date(startedAt.getTime() + (i + 1) * 24 * HOUR),
          eventId: `seed-${SEED_FIRST_ID}-0-${i}`,
        })),
        ...[ada, bayo].map((member, i) => ({
          circleId: active.id,
          roundIndex: 1,
          member,
          amount: (50n * UNIT).toString(),
          onTime: true,
          ledger: 2,
          txHash: 'seed',
          createdAt: new Date(now - (i + 1) * HOUR),
          eventId: `seed-${SEED_FIRST_ID}-1-${i}`,
        })),
      ],
    });
    await prisma.defaultRecord.create({
      data: {
        circleId: active.id,
        roundIndex: 0,
        member: dami,
        covered: (50n * UNIT).toString(),
        shortfall: '0',
        ledger: 1,
        txHash: 'seed',
        createdAt: new Date(startedAt.getTime() + week + HOUR),
        eventId: `seed-${SEED_FIRST_ID}-default-0`,
      },
    });

    // 2. Open circle waiting for members.
    await prisma.circle.create({
      data: {
        contractId,
        chainId: SEED_FIRST_ID + 1n,
        admin: bayo,
        token,
        contributionAmount: (20n * UNIT).toString(),
        collateralAmount: (20n * UNIT).toString(),
        periodSecs: 30 * 24 * 3600,
        maxMembers: 6,
        memberCount: 1,
        payoutOrder: 'SHUFFLED',
        status: 'OPEN',
        createdAt: new Date(now - 6 * HOUR),
        createdLedger: 1,
        createdTxHash: 'seed',
        members: {
          create: {
            address: bayo,
            joinIndex: 0,
            collateralLocked: (20n * UNIT).toString(),
            collateralRemaining: (20n * UNIT).toString(),
            joinedAt: new Date(now - 5 * HOUR),
          },
        },
      },
    });
    await prisma.circleMetadata.create({
      data: {
        contractId,
        chainId: SEED_FIRST_ID + 1n,
        name: 'Yaba Tech Hub Savers',
        description: 'Monthly circle, shuffled payout order.',
        updatedBy: bayo,
      },
    });
    await prisma.wallet.createMany({
      data: [
        { address: ada, email: 'ada@example.com' },
        { address: dami, email: 'dami@example.com' },
      ],
      skipDuplicates: true,
    });

    console.warn(`Seeded circles ${SEED_FIRST_ID} and ${SEED_FIRST_ID + 1n}. Demo wallets:`);
    members.forEach((m) => console.warn(`  ${m}`));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
