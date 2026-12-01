import { ForbiddenException, GoneException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import { ALICE, BOB, CAROL } from '../../test/fixtures/events';
import { testEnv } from '../../test/helpers/env';
import type { CirclesService } from '../circles/circles.service';
import type { PrismaService } from '../prisma/prisma.service';
import { generateInviteCode, inviteState, InvitesService } from './invites.service';

const env = testEnv();
const NOW = new Date('2026-12-01T12:00:00Z');

function makeService(opts: {
  participants?: { admin: string; members: string[] } | null;
  invite?: Record<string, unknown> | null;
}) {
  const create = vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({
    uses: 0,
    ...data,
  }));
  const prisma = {
    invite: {
      create,
      findUnique: vi.fn(async () => opts.invite ?? null),
    },
    circle: { findUnique: vi.fn(async () => null) },
    circleMetadata: { findUnique: vi.fn(async () => null) },
  } as unknown as PrismaService;
  const circles = {
    participants: vi.fn(async () => (opts.participants === undefined ? null : opts.participants)),
  } as unknown as CirclesService;
  return { service: new InvitesService(prisma, circles, env), create };
}

describe('invite codes', () => {
  it('are 12 URL-safe characters and unique', () => {
    const codes = new Set(Array.from({ length: 500 }, generateInviteCode));
    expect(codes.size).toBe(500);
    for (const code of codes) expect(code).toMatch(/^[A-Za-z0-9_-]{12}$/);
  });

  it('expire and run out', () => {
    const later = new Date(NOW.getTime() + 1000);
    expect(inviteState({ expiresAt: later, maxUses: null, uses: 50 }, NOW)).toBe('valid');
    expect(inviteState({ expiresAt: NOW, maxUses: null, uses: 0 }, NOW)).toBe('expired');
    expect(inviteState({ expiresAt: later, maxUses: 2, uses: 2 }, NOW)).toBe('exhausted');
    expect(inviteState({ expiresAt: later, maxUses: 2, uses: 1 }, NOW)).toBe('valid');
  });
});

describe('InvitesService', () => {
  it('lets the admin or a member create an invite', async () => {
    const { service, create } = makeService({ participants: { admin: ALICE, members: [BOB] } });
    const invite = await service.create(1n, BOB, { expiresInHours: 2, maxUses: 3 }, NOW);
    expect(invite.url).toBe(`http://localhost:3000/join/${invite.code}`);
    expect(invite.expiresAt).toBe('2026-12-01T14:00:00.000Z');
    expect(invite.maxUses).toBe(3);
    expect(create).toHaveBeenCalledOnce();

    const adminInvite = await service.create(1n, ALICE, {}, NOW);
    expect(adminInvite.expiresAt).toBe('2026-12-08T12:00:00.000Z');
  });

  it('refuses outsiders and unknown circles', async () => {
    const { service } = makeService({ participants: { admin: ALICE, members: [BOB] } });
    await expect(service.create(1n, CAROL, {}, NOW)).rejects.toBeInstanceOf(ForbiddenException);
    const missing = makeService({ participants: null }).service;
    await expect(missing.create(9n, ALICE, {}, NOW)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('resolves valid invites and rejects expired or foreign ones', async () => {
    const base = {
      code: 'abc',
      contractId: env.CIRCLE_CONTRACT_ID,
      chainId: 1n,
      createdBy: ALICE,
      maxUses: null,
      uses: 0,
    };
    const valid = makeService({
      invite: { ...base, expiresAt: new Date(NOW.getTime() + 1) },
    }).service;
    await expect(valid.resolve('abc', NOW)).resolves.toMatchObject({ circleId: '1', circle: null });

    const expired = makeService({ invite: { ...base, expiresAt: NOW } }).service;
    await expect(expired.resolve('abc', NOW)).rejects.toBeInstanceOf(GoneException);

    const foreign = makeService({
      invite: { ...base, contractId: 'COTHER', expiresAt: new Date(NOW.getTime() + 1) },
    }).service;
    await expect(foreign.resolve('abc', NOW)).rejects.toBeInstanceOf(NotFoundException);
  });
});
