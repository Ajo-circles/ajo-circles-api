import 'reflect-metadata';

import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Keypair, Transaction, type rpc } from '@stellar/stellar-sdk';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AppModule } from '../../src/app.module';
import { ENV } from '../../src/config/env';
import { decodeEvent, type CircleEvent } from '../../src/indexer/event-decoder';
import type { EventSource } from '../../src/indexer/event-source';
import { EVENT_SOURCE } from '../../src/indexer/event-source';
import { IndexerService } from '../../src/indexer/indexer.service';
import { projectEvent } from '../../src/indexer/projector';
import { PrismaService } from '../../src/prisma/prisma.service';
import { RemindersService } from '../../src/reminders/reminders.service';
import { MailerService } from '../../src/reminders/mailer.service';
import { setupApp } from '../../src/setup-app';
import { StellarService } from '../../src/stellar/stellar.service';
import { ALICE, BOB, CAROL, FIXTURE_CONTRACT_ID, fixtureEvents } from '../fixtures/events';
import { testEnv } from '../helpers/env';

const LATEST = 6_100_000;

/** Serves a fixed list of events in pages; the cursor is the next index. */
class FakeEventSource implements EventSource {
  readonly calls: rpc.Api.GetEventsRequest[] = [];
  constructor(private readonly events: rpc.Api.EventResponse[]) {}

  async getHealth() {
    return { latestLedger: LATEST, oldestLedger: 6_000_000 };
  }

  async getEvents(req: rpc.Api.GetEventsRequest): Promise<rpc.Api.GetEventsResponse> {
    this.calls.push(req);
    const start = 'cursor' in req && req.cursor ? Number(req.cursor) : 0;
    const page = this.events.slice(start, start + (req.limit ?? 100));
    return {
      events: page,
      cursor: String(start + page.length),
      latestLedger: LATEST,
      oldestLedger: 6_000_000,
      latestLedgerCloseTime: '',
      oldestLedgerCloseTime: '',
    };
  }
}

const env = testEnv({
  DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://ajo:ajo@localhost:5432/ajo_test',
  CIRCLE_CONTRACT_ID: FIXTURE_CONTRACT_ID,
  INDEXER_PAGE_LIMIT: '10',
});
const fakeStellar = {
  server: {},
  contractId: FIXTURE_CONTRACT_ID,
  networkPassphrase: env.STELLAR_NETWORK_PASSPHRASE,
  readCircle: async () => null,
} as unknown as StellarService;

describe('API + indexer against Postgres', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let indexer: IndexerService;
  const source = new FakeEventSource(fixtureEvents());

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ENV)
      .useValue(env)
      .overrideProvider(EVENT_SOURCE)
      .useValue(source)
      .overrideProvider(StellarService)
      .useValue(fakeStellar)
      .compile();
    app = moduleRef.createNestApplication({ logger: ['error'] });
    setupApp(app, env);
    await app.init();
    prisma = app.get(PrismaService);
    indexer = app.get(IndexerService);
  });

  afterAll(async () => {
    await app?.close();
  });

  describe('indexer', () => {
    it('projects all testnet events page by page', async () => {
      const pages: number[] = [];
      for (;;) {
        const result = await indexer.syncOnce();
        pages.push(result.fetched);
        if (!result.hasMore) break;
      }
      expect(pages).toEqual([10, 10, 7]);
      expect(await prisma.chainEvent.count()).toBe(27);

      const c1 = await prisma.circle.findFirstOrThrow({ where: { chainId: 1n } });
      expect(c1).toMatchObject({ status: 'ACTIVE', currentRound: 1, memberCount: 3 });
      const c2 = await prisma.circle.findFirstOrThrow({ where: { chainId: 2n } });
      expect(c2.status).toBe('CLOSED');
      expect(c2.closedAt).not.toBeNull();

      const rounds2 = await prisma.round.findMany({
        where: { circleId: c2.id },
        orderBy: { index: 'asc' },
      });
      expect(rounds2.map((r) => [r.recipient, r.paidOut, r.amountPaid?.toFixed(0)])).toEqual([
        [ALICE, true, '300000000'],
        [BOB, true, '300000000'],
        [CAROL, true, '300000000'],
      ]);
      expect(await prisma.contribution.count()).toBe(12);

      const cursor = await prisma.indexerCursor.findUniqueOrThrow({
        where: { id: FIXTURE_CONTRACT_ID },
      });
      expect(cursor).toMatchObject({ cursor: '27', lastLedger: LATEST });
    });

    it('is idempotent when events are replayed', async () => {
      await prisma.indexerCursor.delete({ where: { id: FIXTURE_CONTRACT_ID } });
      const replay = await indexer.syncOnce();
      expect(replay).toMatchObject({ fetched: 10, applied: 0 });
      expect(await prisma.chainEvent.count()).toBe(27);
      expect(await prisma.contribution.count()).toBe(12);
      // Finish the replay so the cursor is back at the end.
      while ((await indexer.syncOnce()).hasMore) {
        /* drain */
      }
    });

    it('resumes from the stored cursor after a restart', async () => {
      const restarted = new FakeEventSource(fixtureEvents());
      const fresh = new IndexerService(prisma, env, restarted, fakeStellar);
      const result = await fresh.syncOnce();
      expect(restarted.calls[0]).toMatchObject({ cursor: '27' });
      expect(result).toMatchObject({ fetched: 0, applied: 0 });
    });

    it('applies defaults: collateral covers the missed contribution', async () => {
      const contractId = FIXTURE_CONTRACT_ID;
      const meta = (n: number) => ({
        contractId,
        eventId: `synthetic-${n}`,
        ledger: 7_000_000 + n,
        closedAt: new Date(Date.UTC(2026, 11, 2, 0, n)),
        txHash: `tx${n}`,
      });
      const events: CircleEvent[] = [
        {
          type: 'circle_created',
          circleId: 900n,
          admin: ALICE,
          token: 'CT',
          contributionAmount: 10n,
          periodSecs: 60n,
          maxMembers: 2,
          collateralAmount: 5n,
          payoutOrder: 0,
        },
        { type: 'joined', circleId: 900n, member: ALICE, collateral: 5n, memberCount: 1 },
        { type: 'joined', circleId: 900n, member: BOB, collateral: 5n, memberCount: 2 },
        {
          type: 'started',
          circleId: 900n,
          startedAt: 1_800_000_000n,
          firstDeadline: 1_800_000_060n,
          payoutQueue: [ALICE, BOB],
        },
        { type: 'contributed', circleId: 900n, round: 0, member: ALICE, amount: 10n, onTime: true },
        { type: 'defaulted', circleId: 900n, round: 0, member: BOB, covered: 5n, shortfall: 5n },
        {
          type: 'paid_out',
          circleId: 900n,
          round: 0,
          recipient: ALICE,
          amount: 15n,
          shortfall: 5n,
          nextDeadline: 1_800_000_200n,
        },
      ];
      for (const [i, event] of events.entries()) {
        await prisma.$transaction((tx) => projectEvent(tx, event, meta(i), async () => null));
      }

      const circle = await prisma.circle.findFirstOrThrow({ where: { chainId: 900n } });
      const bob = await prisma.member.findFirstOrThrow({
        where: { circleId: circle.id, address: BOB },
      });
      expect(bob.defaulted).toBe(true);
      expect(bob.collateralRemaining.toFixed(0)).toBe('0');
      const r1 = await prisma.round.findFirstOrThrow({ where: { circleId: circle.id, index: 1 } });
      expect(r1.deadline.getTime()).toBe(1_800_000_200_000);
      expect(circle.currentRound).toBe(1);

      const res = await request(app.getHttpServer()).get(`/circles/900`).expect(200);
      expect(res.body.rounds[0].defaults).toEqual([
        expect.objectContaining({ member: BOB, covered: '5', shortfall: '5' }),
      ]);
    });

    it('decodes fixture events without unknown types', () => {
      expect(fixtureEvents().every((e) => decodeEvent(e.topic, e.value) !== null)).toBe(true);
    });
  });

  describe('REST', () => {
    it('lists and filters circles', async () => {
      const all = await request(app.getHttpServer()).get('/circles').expect(200);
      expect(all.body.total).toBe(3);
      const closed = await request(app.getHttpServer()).get('/circles?status=CLOSED').expect(200);
      expect((closed.body.items as { id: string }[]).map((c) => c.id)).toEqual(['2']);
      const mine = await request(app.getHttpServer()).get(`/circles?member=${CAROL}`).expect(200);
      expect(mine.body.total).toBe(2);
      await request(app.getHttpServer()).get('/circles?status=NOPE').expect(400);
    });

    it('returns a circle dashboard', async () => {
      const res = await request(app.getHttpServer()).get('/circles/1').expect(200);
      expect(res.body).toMatchObject({
        id: '1',
        status: 'ACTIVE',
        contributionAmount: '100000000',
        nextRecipient: BOB,
      });
      expect((res.body.members as { address: string }[]).map((m) => m.address)).toEqual([
        ALICE,
        BOB,
        CAROL,
      ]);
      expect(res.body.rounds[0].contributions).toHaveLength(3);
      await request(app.getHttpServer()).get('/circles/404').expect(404);
      await request(app.getHttpServer()).get('/circles/abc').expect(400);
    });

    it('computes reliability across circles', async () => {
      const res = await request(app.getHttpServer())
        .get(`/wallets/${ALICE}/reliability`)
        .expect(200);
      // Alice paid every settled round on time: 4 on testnet + 1 in synthetic circle 900.
      expect(res.body).toMatchObject({
        score: 100,
        grade: 'excellent',
        settledRounds: 5,
        onTime: 5,
        missed: 0,
      });
      // Bob missed round 0 of circle 900 and was covered by collateral.
      const bob = await request(app.getHttpServer()).get(`/wallets/${BOB}/reliability`).expect(200);
      expect(bob.body).toMatchObject({
        settledRounds: 5,
        onTime: 4,
        missed: 1,
        score: 80,
        grade: 'good',
      });
      await request(app.getHttpServer()).get('/wallets/not-an-address/reliability').expect(400);
    });

    it('reports health', async () => {
      const res = await request(app.getHttpServer()).get('/health').expect(200);
      expect(res.body).toMatchObject({ database: 'up', status: 'ok' });
    });

    it('serves OpenAPI docs', async () => {
      const res = await request(app.getHttpServer()).get('/docs-json').expect(200);
      expect(Object.keys(res.body.paths)).toEqual(
        expect.arrayContaining([
          '/circles',
          '/auth/challenge',
          '/wallets/{address}/reliability',
          '/health',
        ]),
      );
    });
  });

  describe('auth, metadata and invites', () => {
    const wallet = Keypair.random();
    const outsider = Keypair.random();
    let token = '';

    async function signIn(kp: Keypair): Promise<string> {
      const challenge = await request(app.getHttpServer())
        .get(`/auth/challenge?account=${kp.publicKey()}`)
        .expect(200);
      const tx = new Transaction(challenge.body.transaction, challenge.body.networkPassphrase);
      tx.sign(kp);
      const session = await request(app.getHttpServer())
        .post('/auth/verify')
        .send({ transaction: tx.toXDR() })
        .expect(200);
      return session.body.token as string;
    }

    beforeAll(async () => {
      token = await signIn(wallet);
      await prisma.circle.create({
        data: {
          contractId: FIXTURE_CONTRACT_ID,
          chainId: 500n,
          admin: wallet.publicKey(),
          token: 'CT',
          contributionAmount: '10',
          periodSecs: 60,
          maxMembers: 2,
          collateralAmount: '0',
          payoutOrder: 'JOIN_ORDER',
          createdAt: new Date(),
          createdLedger: 1,
          createdTxHash: 'x',
        },
      });
    });

    it('signs in with a wallet signature and reads /me', async () => {
      await request(app.getHttpServer()).get('/me').expect(401);
      const me = await request(app.getHttpServer())
        .get('/me')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(me.body).toEqual({ address: wallet.publicKey(), email: null, remindersEnabled: true });
      const updated = await request(app.getHttpServer())
        .patch('/me')
        .set('Authorization', `Bearer ${token}`)
        .send({ email: 'Ada@Example.com' })
        .expect(200);
      expect(updated.body.email).toBe('ada@example.com');
      await request(app.getHttpServer())
        .patch('/me')
        .set('Authorization', `Bearer ${token}`)
        .send({ email: 'not-an-email' })
        .expect(400);
    });

    it('only lets the circle admin rename it', async () => {
      const outsiderToken = await signIn(outsider);
      await request(app.getHttpServer())
        .patch('/circles/500/metadata')
        .set('Authorization', `Bearer ${outsiderToken}`)
        .send({ name: 'Hijack' })
        .expect(403);
      await request(app.getHttpServer())
        .patch('/circles/500/metadata')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: '  Yaba Tailors Ajo ', description: 'Fridays' })
        .expect(200);
      const circle = await request(app.getHttpServer()).get('/circles/500').expect(200);
      expect(circle.body).toMatchObject({ name: 'Yaba Tailors Ajo', description: 'Fridays' });
    });

    it('creates, resolves and accepts invites', async () => {
      const outsiderToken = await signIn(outsider);
      await request(app.getHttpServer())
        .post('/circles/500/invites')
        .set('Authorization', `Bearer ${outsiderToken}`)
        .send({})
        .expect(403);
      const created = await request(app.getHttpServer())
        .post('/circles/500/invites')
        .set('Authorization', `Bearer ${token}`)
        .send({ maxUses: 1 })
        .expect(201);
      expect(created.body.url).toMatch(/\/join\/[\w-]{12}$/);

      const resolved = await request(app.getHttpServer())
        .get(`/invites/${created.body.code}`)
        .expect(200);
      expect(resolved.body.circle).toMatchObject({ id: '500', name: 'Yaba Tailors Ajo' });

      await request(app.getHttpServer())
        .post(`/invites/${created.body.code}/accept`)
        .set('Authorization', `Bearer ${outsiderToken}`)
        .expect(200);
      await request(app.getHttpServer()).get(`/invites/${created.body.code}`).expect(410);
      await request(app.getHttpServer()).get('/invites/doesnotexist').expect(404);
    });
  });

  describe('reminders', () => {
    it('emails unpaid members of the current round once', async () => {
      await prisma.wallet.upsert({
        where: { address: BOB },
        create: { address: BOB, email: 'bob@example.com' },
        update: { email: 'bob@example.com' },
      });
      await prisma.wallet.upsert({
        where: { address: CAROL },
        create: { address: CAROL, email: 'carol@example.com', remindersEnabled: false },
        update: {},
      });

      const circle = await prisma.circle.findFirstOrThrow({ where: { chainId: 1n } });
      const round = await prisma.round.findFirstOrThrow({
        where: { circleId: circle.id, index: 1 },
      });
      const reminders = app.get(RemindersService);
      const mailer = app.get(MailerService);
      const oneHourBefore = new Date(round.deadline.getTime() - 3_600_000);

      expect(await reminders.runOnce(oneHourBefore)).toBe(1);
      expect(mailer.outbox.at(-1)).toMatchObject({ to: 'bob@example.com' });
      expect(await reminders.runOnce(oneHourBefore)).toBe(0);
      // Outside the lead window: nothing to send.
      expect(await reminders.runOnce(new Date(round.deadline.getTime() - 48 * 3_600_000))).toBe(0);
    });
  });
});
