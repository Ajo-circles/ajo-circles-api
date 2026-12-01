import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import { ENV, type Env } from '../config/env';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { StellarService } from '../stellar/stellar.service';
import type {
  CircleDetailDto,
  CircleListDto,
  ListCirclesQueryDto,
  MemberDto,
  MetadataDto,
  RoundDto,
  UpdateMetadataDto,
} from './circles.dto';
import { toCircleDetail, toCircleSummary, toMember } from './circles.mapper';

@Injectable()
export class CirclesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stellar: StellarService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  private get contractId(): string {
    return this.env.CIRCLE_CONTRACT_ID;
  }

  async list(query: ListCirclesQueryDto): Promise<CircleListDto> {
    const where: Prisma.CircleWhereInput = {
      contractId: this.contractId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.admin ? { admin: query.admin } : {}),
      ...(query.member ? { members: { some: { address: query.member, exited: false } } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.circle.findMany({
        where,
        orderBy: { chainId: 'desc' },
        take: query.limit,
        skip: query.offset,
        include: { rounds: { where: { paidOut: false }, orderBy: { index: 'asc' }, take: 1 } },
      }),
      this.prisma.circle.count({ where }),
    ]);
    const metadata = await this.metadataFor(rows.map((r) => r.chainId));
    return {
      items: rows.map((row) => toCircleSummary(row, metadata.get(row.chainId))),
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }

  async get(chainId: bigint): Promise<CircleDetailDto> {
    const circle = await this.prisma.circle.findUnique({
      where: { contractId_chainId: { contractId: this.contractId, chainId } },
      include: {
        members: { where: { exited: false }, orderBy: { joinIndex: 'asc' } },
        rounds: { orderBy: { index: 'asc' } },
        contributions: { orderBy: { createdAt: 'asc' } },
        defaults: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!circle) throw new NotFoundException(`Circle ${chainId} has not been indexed`);
    const metadata = await this.metadataFor([chainId]);
    return toCircleDetail(circle, metadata.get(chainId));
  }

  async rounds(chainId: bigint): Promise<RoundDto[]> {
    return (await this.get(chainId)).rounds;
  }

  async members(chainId: bigint): Promise<MemberDto[]> {
    const circle = await this.prisma.circle.findUnique({
      where: { contractId_chainId: { contractId: this.contractId, chainId } },
      include: { members: { where: { exited: false }, orderBy: { joinIndex: 'asc' } } },
    });
    if (!circle) throw new NotFoundException(`Circle ${chainId} has not been indexed`);
    return circle.members.map(toMember);
  }

  /**
   * Sets the off-chain name. Only the circle admin may do this; the admin is
   * read from the index, or from the contract if the indexer has not caught up.
   */
  async updateMetadata(
    chainId: bigint,
    wallet: string,
    dto: UpdateMetadataDto,
  ): Promise<MetadataDto> {
    const admin = await this.adminOf(chainId);
    if (!admin) throw new NotFoundException(`Circle ${chainId} does not exist`);
    if (admin !== wallet) throw new ForbiddenException('Only the circle admin can rename it');

    const saved = await this.prisma.circleMetadata.upsert({
      where: { contractId_chainId: { contractId: this.contractId, chainId } },
      create: {
        contractId: this.contractId,
        chainId,
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
        updatedBy: wallet,
      },
      update: {
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
        updatedBy: wallet,
      },
    });
    return { id: chainId.toString(), name: saved.name, description: saved.description };
  }

  /** Admin and members, from the index or the chain. Null if the circle does not exist. */
  async participants(chainId: bigint): Promise<{ admin: string; members: string[] } | null> {
    const circle = await this.prisma.circle.findUnique({
      where: { contractId_chainId: { contractId: this.contractId, chainId } },
      include: { members: { where: { exited: false }, select: { address: true } } },
    });
    if (circle) return { admin: circle.admin, members: circle.members.map((m) => m.address) };
    const onChain = await this.stellar.readCircle(chainId);
    return onChain ? { admin: onChain.admin, members: onChain.members } : null;
  }

  private async adminOf(chainId: bigint): Promise<string | null> {
    return (await this.participants(chainId))?.admin ?? null;
  }

  private async metadataFor(chainIds: bigint[]) {
    const rows = await this.prisma.circleMetadata.findMany({
      where: { contractId: this.contractId, chainId: { in: chainIds } },
    });
    return new Map(rows.map((r) => [r.chainId, r]));
  }
}
