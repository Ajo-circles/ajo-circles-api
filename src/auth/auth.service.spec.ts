import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Keypair, Transaction } from '@stellar/stellar-sdk';
import { beforeEach, describe, expect, it } from 'vitest';

import { TEST_SERVER_KEYPAIR, testEnv } from '../../test/helpers/env';
import type { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';

interface ChallengeRow {
  id: string;
  account: string;
  expiresAt: Date;
  usedAt: Date | null;
}

/** Minimal in-memory stand-in for the two Prisma models AuthService touches. */
function fakePrisma() {
  const challenges = new Map<string, ChallengeRow>();
  const wallets = new Map<string, { address: string; lastLoginAt: Date }>();
  const prisma = {
    authChallenge: {
      create: async ({ data }: { data: Omit<ChallengeRow, 'usedAt'> }) => {
        challenges.set(data.id, { ...data, usedAt: null });
        return data;
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: { id: string; account: string; usedAt: null; expiresAt: { gt: Date } };
        data: { usedAt: Date };
      }) => {
        const row = challenges.get(where.id);
        if (
          !row ||
          row.account !== where.account ||
          row.usedAt ||
          row.expiresAt <= where.expiresAt.gt
        ) {
          return { count: 0 };
        }
        row.usedAt = data.usedAt;
        return { count: 1 };
      },
    },
    wallet: {
      upsert: async ({
        where,
        create,
      }: {
        where: { address: string };
        create: { address: string; lastLoginAt: Date };
      }) => {
        wallets.set(where.address, create);
        return create;
      },
    },
  };
  return { prisma: prisma as unknown as PrismaService, challenges, wallets };
}

describe('AuthService (SEP-10 style)', () => {
  const env = testEnv();
  const jwt = new JwtService({ secret: env.JWT_SECRET });
  let fake: ReturnType<typeof fakePrisma>;
  let auth: AuthService;
  const client = Keypair.random();

  const sign = (xdr: string, ...signers: Keypair[]) => {
    const tx = new Transaction(xdr, env.STELLAR_NETWORK_PASSPHRASE);
    signers.forEach((s) => tx.sign(s));
    return tx.toXDR();
  };

  beforeEach(() => {
    fake = fakePrisma();
    auth = new AuthService(fake.prisma, jwt, env);
  });

  it('issues a challenge signed by the server', async () => {
    const challenge = await auth.createChallenge(client.publicKey());
    const tx = new Transaction(challenge.transaction, env.STELLAR_NETWORK_PASSPHRASE);
    expect(tx.source).toBe(TEST_SERVER_KEYPAIR.publicKey());
    expect(tx.signatures).toHaveLength(1);
    expect(tx.sequence).toBe('0');
    expect(fake.challenges.size).toBe(1);
  });

  it('rejects non-account addresses', async () => {
    await expect(
      auth.createChallenge('CBG72AWLFSARFQ3D45ZLSDLCVPKE6HKJXJ6ELPUYX5QCDHSKRI2F32KI'),
    ).rejects.toThrow(/public key/);
  });

  it('exchanges a client-signed challenge for a JWT', async () => {
    const { transaction } = await auth.createChallenge(client.publicKey());
    const session = await auth.verifyChallenge(sign(transaction, client));
    expect(session.account).toBe(client.publicKey());
    const payload = await jwt.verifyAsync<{ sub: string }>(session.token);
    expect(payload.sub).toBe(client.publicKey());
    expect(fake.wallets.has(client.publicKey())).toBe(true);
  });

  it('rejects an unsigned challenge', async () => {
    const { transaction } = await auth.createChallenge(client.publicKey());
    await expect(auth.verifyChallenge(transaction)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects a challenge signed by someone else', async () => {
    const { transaction } = await auth.createChallenge(client.publicKey());
    await expect(auth.verifyChallenge(sign(transaction, Keypair.random()))).rejects.toThrow(
      /Challenge rejected/,
    );
  });

  it('rejects replays', async () => {
    const { transaction } = await auth.createChallenge(client.publicKey());
    const signed = sign(transaction, client);
    await auth.verifyChallenge(signed);
    await expect(auth.verifyChallenge(signed)).rejects.toThrow(/already used/);
  });

  it('rejects challenges this server never issued', async () => {
    const other = new AuthService(fakePrisma().prisma, jwt, env);
    const { transaction } = await other.createChallenge(client.publicKey());
    await expect(auth.verifyChallenge(sign(transaction, client))).rejects.toThrow(/unknown/);
  });

  it('rejects expired challenges', async () => {
    const issued = new Date(Date.now() - 10 * 60_000);
    const { transaction } = await auth.createChallenge(client.publicKey(), issued);
    // Signature checks pass (the tx time bounds are still valid) but the stored row has expired.
    await expect(auth.verifyChallenge(sign(transaction, client))).rejects.toThrow(/expired/);
  });

  it('rejects garbage input', async () => {
    await expect(auth.verifyChallenge('not-xdr')).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
