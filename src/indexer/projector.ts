import type { Prisma } from '../generated/prisma/client';
import type { CircleEvent } from './event-decoder';

type Tx = Prisma.TransactionClient;

export interface EventMeta {
  contractId: string;
  eventId: string;
  ledger: number;
  closedAt: Date;
  txHash: string;
}

/** Circle terms as read from the contract, used when history is missing. */
export interface ChainCircleTerms {
  admin: string;
  token: string;
  contributionAmount: bigint;
  periodSecs: bigint;
  maxMembers: number;
  collateralAmount: bigint;
  payoutOrder: number;
  createdAt: bigint;
}

export type LoadCircleFromChain = (circleId: bigint) => Promise<ChainCircleTerms | null>;

const toDate = (unixSecs: bigint): Date => new Date(Number(unixSecs) * 1000);
const payoutOrder = (n: number): 'JOIN_ORDER' | 'SHUFFLED' => (n === 1 ? 'SHUFFLED' : 'JOIN_ORDER');

/**
 * Finds the circle row for an event. If the indexer never saw
 * `circle_created` (it fell outside RPC retention), the terms are backfilled
 * from contract state so later events can still be applied.
 */
async function ensureCircle(
  tx: Tx,
  meta: EventMeta,
  circleId: bigint,
  loadFromChain: LoadCircleFromChain,
) {
  const where = { contractId_chainId: { contractId: meta.contractId, chainId: circleId } };
  const existing = await tx.circle.findUnique({ where });
  if (existing) return existing;

  const terms = await loadFromChain(circleId);
  if (!terms) {
    throw new Error(`circle ${circleId} not found in index or on chain`);
  }
  return tx.circle.create({
    data: {
      contractId: meta.contractId,
      chainId: circleId,
      admin: terms.admin,
      token: terms.token,
      contributionAmount: terms.contributionAmount.toString(),
      periodSecs: Number(terms.periodSecs),
      maxMembers: terms.maxMembers,
      collateralAmount: terms.collateralAmount.toString(),
      payoutOrder: payoutOrder(terms.payoutOrder),
      createdAt: toDate(terms.createdAt),
      createdLedger: meta.ledger,
      createdTxHash: 'backfilled',
    },
  });
}

/** Applies one decoded event to the read model. Must run inside a transaction. */
export async function projectEvent(
  tx: Tx,
  event: CircleEvent,
  meta: EventMeta,
  loadFromChain: LoadCircleFromChain,
): Promise<void> {
  switch (event.type) {
    case 'circle_created': {
      await tx.circle.upsert({
        where: { contractId_chainId: { contractId: meta.contractId, chainId: event.circleId } },
        create: {
          contractId: meta.contractId,
          chainId: event.circleId,
          admin: event.admin,
          token: event.token,
          contributionAmount: event.contributionAmount.toString(),
          periodSecs: Number(event.periodSecs),
          maxMembers: event.maxMembers,
          collateralAmount: event.collateralAmount.toString(),
          payoutOrder: payoutOrder(event.payoutOrder),
          createdAt: meta.closedAt,
          createdLedger: meta.ledger,
          createdTxHash: meta.txHash,
        },
        update: { createdLedger: meta.ledger, createdTxHash: meta.txHash },
      });
      return;
    }

    case 'joined': {
      const circle = await ensureCircle(tx, meta, event.circleId, loadFromChain);
      const fields = {
        joinIndex: event.memberCount - 1,
        collateralLocked: event.collateral.toString(),
        collateralRemaining: event.collateral.toString(),
        joinedAt: meta.closedAt,
        exited: false,
        defaulted: false,
        receivedPayout: false,
        payoutRound: null,
      };
      await tx.member.upsert({
        where: { circleId_address: { circleId: circle.id, address: event.member } },
        create: { circleId: circle.id, address: event.member, ...fields },
        update: fields,
      });
      await tx.circle.update({
        where: { id: circle.id },
        data: { memberCount: event.memberCount },
      });
      return;
    }

    case 'exited': {
      const circle = await ensureCircle(tx, meta, event.circleId, loadFromChain);
      await tx.member.updateMany({
        where: { circleId: circle.id, address: event.member },
        data: { exited: true, collateralRemaining: '0' },
      });
      await tx.circle.update({
        where: { id: circle.id },
        data: { memberCount: event.memberCount },
      });
      return;
    }

    case 'started': {
      const circle = await ensureCircle(tx, meta, event.circleId, loadFromChain);
      await tx.circle.update({
        where: { id: circle.id },
        data: { status: 'ACTIVE', startedAt: toDate(event.startedAt), currentRound: 0 },
      });
      // Pre-create every round on the fixed schedule; `paid_out` corrects
      // each next deadline if a payout ran late.
      const period = BigInt(circle.periodSecs);
      await tx.round.createMany({
        data: event.payoutQueue.map((recipient, index) => ({
          circleId: circle.id,
          index,
          recipient,
          deadline: toDate(
            index === 0 ? event.firstDeadline : event.startedAt + period * BigInt(index + 1),
          ),
        })),
        skipDuplicates: true,
      });
      for (const [index, address] of event.payoutQueue.entries()) {
        await tx.member.updateMany({
          where: { circleId: circle.id, address },
          data: { payoutRound: index },
        });
      }
      return;
    }

    case 'contributed': {
      const circle = await ensureCircle(tx, meta, event.circleId, loadFromChain);
      await tx.contribution.createMany({
        data: [
          {
            circleId: circle.id,
            roundIndex: event.round,
            member: event.member,
            amount: event.amount.toString(),
            onTime: event.onTime,
            ledger: meta.ledger,
            txHash: meta.txHash,
            createdAt: meta.closedAt,
            eventId: meta.eventId,
          },
        ],
        skipDuplicates: true,
      });
      return;
    }

    case 'defaulted': {
      const circle = await ensureCircle(tx, meta, event.circleId, loadFromChain);
      await tx.defaultRecord.createMany({
        data: [
          {
            circleId: circle.id,
            roundIndex: event.round,
            member: event.member,
            covered: event.covered.toString(),
            shortfall: event.shortfall.toString(),
            ledger: meta.ledger,
            txHash: meta.txHash,
            createdAt: meta.closedAt,
            eventId: meta.eventId,
          },
        ],
        skipDuplicates: true,
      });
      await tx.member.updateMany({
        where: { circleId: circle.id, address: event.member },
        data: {
          defaulted: true,
          collateralRemaining: { decrement: event.covered.toString() },
        },
      });
      return;
    }

    case 'paid_out': {
      const circle = await ensureCircle(tx, meta, event.circleId, loadFromChain);
      const paid = {
        recipient: event.recipient,
        paidOut: true,
        amountPaid: event.amount.toString(),
        shortfall: event.shortfall.toString(),
        paidOutAt: meta.closedAt,
        payoutTxHash: meta.txHash,
      };
      await tx.round.upsert({
        where: { circleId_index: { circleId: circle.id, index: event.round } },
        create: { circleId: circle.id, index: event.round, deadline: meta.closedAt, ...paid },
        update: paid,
      });
      await tx.member.updateMany({
        where: { circleId: circle.id, address: event.recipient },
        data: { receivedPayout: true },
      });

      if (event.nextDeadline > 0n) {
        const next = event.round + 1;
        await tx.round.updateMany({
          where: { circleId: circle.id, index: next },
          data: { deadline: toDate(event.nextDeadline) },
        });
        await tx.circle.update({ where: { id: circle.id }, data: { currentRound: next } });
      } else {
        await tx.circle.update({ where: { id: circle.id }, data: { status: 'COMPLETED' } });
      }
      return;
    }

    case 'closed': {
      const circle = await ensureCircle(tx, meta, event.circleId, loadFromChain);
      await tx.circle.update({
        where: { id: circle.id },
        data: { status: 'CLOSED', closedAt: meta.closedAt },
      });
      await tx.member.updateMany({
        where: { circleId: circle.id },
        data: { collateralRemaining: '0' },
      });
      return;
    }

    case 'upgraded':
      // Recorded in ChainEvent only.
      return;
  }
}
