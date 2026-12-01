import { BadRequestException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Keypair, Transaction, WebAuth } from '@stellar/stellar-sdk';

import { isStellarAccount } from '../common/serialize';
import { ENV, type Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';

export interface ChallengeResponse {
  transaction: string;
  networkPassphrase: string;
  expiresAt: string;
}

export interface SessionResponse {
  token: string;
  account: string;
  expiresAt: string;
}

export interface JwtPayload {
  sub: string;
}

/**
 * Wallet sign-in modelled on SEP-10: the server issues a challenge
 * transaction signed by its own key, the wallet co-signs it, and the server
 * verifies both signatures before issuing a JWT. Transactions are never
 * submitted to the network.
 *
 * Differences from full SEP-10, tracked on the roadmap: only the account's
 * master key is accepted (no multisig thresholds) and there is no
 * stellar.toml / client_domain support.
 */
@Injectable()
export class AuthService {
  private readonly serverKeypair: Keypair;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    @Inject(ENV) private readonly env: Env,
  ) {
    this.serverKeypair = Keypair.fromSecret(env.AUTH_SERVER_SECRET);
  }

  get serverAccount(): string {
    return this.serverKeypair.publicKey();
  }

  async createChallenge(account: string, now = new Date()): Promise<ChallengeResponse> {
    if (!isStellarAccount(account)) {
      throw new BadRequestException('account must be a Stellar public key (G...)');
    }
    const ttl = this.env.AUTH_CHALLENGE_TTL_SECS;
    const transaction = WebAuth.buildChallengeTx(
      this.serverKeypair,
      account,
      this.env.AUTH_HOME_DOMAIN,
      ttl,
      this.env.STELLAR_NETWORK_PASSPHRASE,
      this.env.AUTH_WEB_AUTH_DOMAIN,
    );
    const hash = Buffer.from(
      new Transaction(transaction, this.env.STELLAR_NETWORK_PASSPHRASE).hash(),
    ).toString('hex');
    const expiresAt = new Date(now.getTime() + ttl * 1000);
    await this.prisma.authChallenge.create({ data: { id: hash, account, expiresAt } });
    return {
      transaction,
      networkPassphrase: this.env.STELLAR_NETWORK_PASSPHRASE,
      expiresAt: expiresAt.toISOString(),
    };
  }

  async verifyChallenge(signedTransaction: string, now = new Date()): Promise<SessionResponse> {
    let account: string;
    let hash: string;
    try {
      const { tx, clientAccountID } = WebAuth.readChallengeTx(
        signedTransaction,
        this.serverAccount,
        this.env.STELLAR_NETWORK_PASSPHRASE,
        this.env.AUTH_HOME_DOMAIN,
        this.env.AUTH_WEB_AUTH_DOMAIN,
      );
      WebAuth.verifyChallengeTxSigners(
        signedTransaction,
        this.serverAccount,
        this.env.STELLAR_NETWORK_PASSPHRASE,
        [clientAccountID],
        this.env.AUTH_HOME_DOMAIN,
        this.env.AUTH_WEB_AUTH_DOMAIN,
      );
      account = clientAccountID;
      hash = Buffer.from(tx.hash()).toString('hex');
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'invalid transaction';
      throw new UnauthorizedException(`Challenge rejected: ${reason}`);
    }

    // Each challenge is single-use and must have been issued by this server.
    const claimed = await this.prisma.authChallenge.updateMany({
      where: { id: hash, account, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    });
    if (claimed.count !== 1) {
      throw new UnauthorizedException('Challenge is unknown, expired or already used');
    }

    await this.prisma.wallet.upsert({
      where: { address: account },
      create: { address: account, lastLoginAt: now },
      update: { lastLoginAt: now },
    });

    const payload: JwtPayload = { sub: account };
    const token = await this.jwt.signAsync(payload, { expiresIn: this.env.JWT_TTL_SECS });
    return {
      token,
      account,
      expiresAt: new Date(now.getTime() + this.env.JWT_TTL_SECS * 1000).toISOString(),
    };
  }
}
