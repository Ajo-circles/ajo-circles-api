import { Inject, Injectable } from '@nestjs/common';

import type { CircleListDto } from '../circles/circles.dto';
import { CirclesService } from '../circles/circles.service';
import { ENV, type Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import {
  addCounts,
  emptyCounts,
  outcomeFor,
  reliabilityGrade,
  reliabilityScore,
  tally,
} from './reliability';
import type { MeDto, ReliabilityDto, UpdateMeDto } from './wallets.dto';

@Injectable()
export class WalletsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly circles: CirclesService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async reliability(address: string): Promise<ReliabilityDto> {
    const memberships = await this.prisma.member.findMany({
      where: { address, exited: false, circle: { contractId: this.env.CIRCLE_CONTRACT_ID } },
      include: {
        circle: {
          include: {
            rounds: { where: { paidOut: true }, select: { index: true } },
            contributions: {
              where: { member: address },
              select: { roundIndex: true, onTime: true },
            },
          },
        },
      },
    });

    const names = await this.prisma.circleMetadata.findMany({
      where: {
        contractId: this.env.CIRCLE_CONTRACT_ID,
        chainId: { in: memberships.map((m) => m.circle.chainId) },
      },
    });
    const nameOf = new Map(names.map((n) => [n.chainId, n.name]));

    let total = emptyCounts();
    const circles = memberships.map((membership) => {
      const { circle } = membership;
      const byRound = new Map(circle.contributions.map((c) => [c.roundIndex, c]));
      const counts = tally(circle.rounds.map((r) => outcomeFor(byRound.get(r.index))));
      total = addCounts(total, counts);
      return {
        circleId: circle.chainId.toString(),
        name: nameOf.get(circle.chainId) ?? null,
        status: circle.status,
        ...counts,
      };
    });

    const score = reliabilityScore(total);
    return {
      address,
      score,
      grade: reliabilityGrade(score),
      ...total,
      circlesJoined: memberships.length,
      payoutsReceived: memberships.filter((m) => m.receivedPayout).length,
      circles,
    };
  }

  circlesFor(address: string, limit = 50, offset = 0): Promise<CircleListDto> {
    return this.circles.list({ member: address, limit, offset });
  }

  async me(address: string): Promise<MeDto> {
    const wallet = await this.prisma.wallet.upsert({
      where: { address },
      create: { address },
      update: {},
    });
    return { address, email: wallet.email, remindersEnabled: wallet.remindersEnabled };
  }

  async updateMe(address: string, dto: UpdateMeDto): Promise<MeDto> {
    const data = {
      ...(dto.email !== undefined ? { email: dto.email?.trim().toLowerCase() ?? null } : {}),
      ...(dto.remindersEnabled !== undefined ? { remindersEnabled: dto.remindersEnabled } : {}),
    };
    const wallet = await this.prisma.wallet.upsert({
      where: { address },
      create: { address, ...data },
      update: data,
    });
    return { address, email: wallet.email, remindersEnabled: wallet.remindersEnabled };
  }
}
