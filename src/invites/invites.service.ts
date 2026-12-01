import {
  ForbiddenException,
  GoneException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';

import { toCircleSummary } from '../circles/circles.mapper';
import { CirclesService } from '../circles/circles.service';
import { ENV, primaryWebOrigin, type Env } from '../config/env';
import type { Invite } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateInviteDto, InviteDto, ResolvedInviteDto } from './invites.dto';

export const DEFAULT_INVITE_HOURS = 168;

/** 12 URL-safe characters (72 bits of entropy). */
export function generateInviteCode(): string {
  return randomBytes(9).toString('base64url');
}

export function inviteState(invite: Pick<Invite, 'expiresAt' | 'maxUses' | 'uses'>, now: Date) {
  if (invite.expiresAt.getTime() <= now.getTime()) return 'expired' as const;
  if (invite.maxUses !== null && invite.uses >= invite.maxUses) return 'exhausted' as const;
  return 'valid' as const;
}

@Injectable()
export class InvitesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly circles: CirclesService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async create(
    chainId: bigint,
    wallet: string,
    dto: CreateInviteDto,
    now = new Date(),
  ): Promise<InviteDto> {
    const participants = await this.circles.participants(chainId);
    if (!participants) throw new NotFoundException(`Circle ${chainId} does not exist`);
    if (participants.admin !== wallet && !participants.members.includes(wallet)) {
      throw new ForbiddenException('Only the circle admin or members can create invites');
    }
    const invite = await this.prisma.invite.create({
      data: {
        code: generateInviteCode(),
        contractId: this.env.CIRCLE_CONTRACT_ID,
        chainId,
        createdBy: wallet,
        expiresAt: new Date(
          now.getTime() + (dto.expiresInHours ?? DEFAULT_INVITE_HOURS) * 3_600_000,
        ),
        maxUses: dto.maxUses ?? null,
      },
    });
    return this.toDto(invite);
  }

  async resolve(code: string, now = new Date()): Promise<ResolvedInviteDto> {
    const invite = await this.prisma.invite.findUnique({ where: { code } });
    if (!invite || invite.contractId !== this.env.CIRCLE_CONTRACT_ID) {
      throw new NotFoundException('Invite not found');
    }
    const state = inviteState(invite, now);
    if (state === 'expired') throw new GoneException('This invite has expired');
    if (state === 'exhausted') throw new GoneException('This invite has been used up');

    const circle = await this.prisma.circle.findUnique({
      where: { contractId_chainId: { contractId: invite.contractId, chainId: invite.chainId } },
      include: { rounds: { where: { paidOut: false }, orderBy: { index: 'asc' }, take: 1 } },
    });
    const metadata = await this.prisma.circleMetadata.findUnique({
      where: { contractId_chainId: { contractId: invite.contractId, chainId: invite.chainId } },
    });
    return {
      ...this.toDto(invite),
      createdBy: invite.createdBy,
      circle: circle ? toCircleSummary(circle, metadata) : null,
    };
  }

  /** Called by the web app after a successful on-chain join. */
  async accept(code: string): Promise<InviteDto> {
    const invite = await this.prisma.invite
      .update({ where: { code }, data: { uses: { increment: 1 } } })
      .catch(() => null);
    if (!invite) throw new NotFoundException('Invite not found');
    return this.toDto(invite);
  }

  private toDto(invite: Invite): InviteDto {
    return {
      code: invite.code,
      url: `${primaryWebOrigin(this.env)}/join/${invite.code}`,
      circleId: invite.chainId.toString(),
      expiresAt: invite.expiresAt.toISOString(),
      maxUses: invite.maxUses,
      uses: invite.uses,
    };
  }
}
