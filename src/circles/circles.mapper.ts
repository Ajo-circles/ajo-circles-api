import { amount, amountOrZero, iso } from '../common/serialize';
import type {
  Circle,
  CircleMetadata,
  Contribution,
  DefaultRecord,
  Member,
  Round,
} from '../generated/prisma/client';
import type {
  CircleDetailDto,
  CircleSummaryDto,
  ContributionDto,
  DefaultDto,
  MemberDto,
  RoundDto,
} from './circles.dto';

type CircleWithCurrent = Circle & { rounds?: Round[] };

export function toCircleSummary(
  circle: CircleWithCurrent,
  metadata?: CircleMetadata | null,
): CircleSummaryDto {
  const current =
    circle.status === 'ACTIVE'
      ? circle.rounds?.find((r) => r.index === circle.currentRound && !r.paidOut)
      : undefined;
  return {
    id: circle.chainId.toString(),
    contractId: circle.contractId,
    name: metadata?.name ?? null,
    description: metadata?.description ?? null,
    admin: circle.admin,
    token: circle.token,
    contributionAmount: amountOrZero(circle.contributionAmount),
    collateralAmount: amountOrZero(circle.collateralAmount),
    periodSecs: circle.periodSecs,
    maxMembers: circle.maxMembers,
    memberCount: circle.memberCount,
    payoutOrder: circle.payoutOrder,
    status: circle.status,
    currentRound: circle.currentRound,
    nextDeadline: iso(current?.deadline),
    nextRecipient: current?.recipient ?? null,
    createdAt: circle.createdAt.toISOString(),
    startedAt: iso(circle.startedAt),
    closedAt: iso(circle.closedAt),
  };
}

export function toMember(member: Member): MemberDto {
  return {
    address: member.address,
    joinIndex: member.joinIndex,
    payoutRound: member.payoutRound,
    collateralLocked: amountOrZero(member.collateralLocked),
    collateralRemaining: amountOrZero(member.collateralRemaining),
    defaulted: member.defaulted,
    receivedPayout: member.receivedPayout,
    joinedAt: member.joinedAt.toISOString(),
  };
}

export function toContribution(c: Contribution): ContributionDto {
  return {
    member: c.member,
    amount: amountOrZero(c.amount),
    onTime: c.onTime,
    txHash: c.txHash,
    createdAt: c.createdAt.toISOString(),
  };
}

export function toDefault(d: DefaultRecord): DefaultDto {
  return {
    member: d.member,
    covered: amountOrZero(d.covered),
    shortfall: amountOrZero(d.shortfall),
    txHash: d.txHash,
    createdAt: d.createdAt.toISOString(),
  };
}

export function toRound(
  round: Round,
  contributions: Contribution[],
  defaults: DefaultRecord[],
): RoundDto {
  return {
    index: round.index,
    recipient: round.recipient,
    deadline: round.deadline.toISOString(),
    paidOut: round.paidOut,
    amountPaid: amount(round.amountPaid),
    shortfall: amount(round.shortfall),
    paidOutAt: iso(round.paidOutAt),
    payoutTxHash: round.payoutTxHash,
    contributions: contributions.filter((c) => c.roundIndex === round.index).map(toContribution),
    defaults: defaults.filter((d) => d.roundIndex === round.index).map(toDefault),
  };
}

export function toCircleDetail(
  circle: Circle & {
    members: Member[];
    rounds: Round[];
    contributions: Contribution[];
    defaults: DefaultRecord[];
  },
  metadata?: CircleMetadata | null,
): CircleDetailDto {
  return {
    ...toCircleSummary(circle, metadata),
    members: circle.members.map(toMember),
    rounds: circle.rounds.map((r) => toRound(r, circle.contributions, circle.defaults)),
  };
}
