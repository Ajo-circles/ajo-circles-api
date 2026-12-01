import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Asset, Keypair, Operation, TransactionBuilder, rpc } from '@stellar/stellar-sdk';

import { isStellarAccount } from '../common/serialize';
import { ENV, type Env } from '../config/env';
import { StellarService } from '../stellar/stellar.service';

export interface FaucetResult {
  txHash: string;
  amount: string;
  asset: string;
}

/**
 * Testnet-only faucet for the TUSDC test asset. Sends a classic payment from
 * the issuer, so the recipient needs a funded account and a TUSDC trustline
 * (the web app sets both up before calling this).
 */
@Injectable()
export class FaucetService {
  private readonly logger = new Logger(FaucetService.name);
  private readonly lastGrant = new Map<string, number>();
  /** Public key of the TUSDC issuer, or null when the faucet has no key. */
  readonly issuerAddress: string | null;

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly stellar: StellarService,
  ) {
    this.issuerAddress = env.TUSDC_ISSUER_SECRET
      ? Keypair.fromSecret(env.TUSDC_ISSUER_SECRET).publicKey()
      : null;
  }

  get enabled(): boolean {
    return (
      this.env.FAUCET_ENABLED &&
      this.env.STELLAR_NETWORK === 'testnet' &&
      Boolean(this.env.TUSDC_ISSUER_SECRET)
    );
  }

  checkRequest(address: string, now = Date.now()): void {
    if (!this.enabled) throw new NotFoundException('The test-token faucet is not enabled');
    if (!isStellarAccount(address)) {
      throw new BadRequestException('address must be a Stellar public key (G...)');
    }
    const last = this.lastGrant.get(address);
    const cooldownMs = this.env.FAUCET_COOLDOWN_SECS * 1000;
    if (last !== undefined && now - last < cooldownMs) {
      const wait = Math.ceil((cooldownMs - (now - last)) / 1000);
      throw new HttpException(`Try again in ${wait}s`, HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  async fund(address: string): Promise<FaucetResult> {
    this.checkRequest(address);
    const issuer = Keypair.fromSecret(this.env.TUSDC_ISSUER_SECRET ?? '');
    const asset = new Asset(this.env.TUSDC_ASSET_CODE, issuer.publicKey());
    const server = this.stellar.server;

    try {
      await server.getAccount(address);
    } catch {
      throw new BadRequestException('Account not found on testnet. Fund it with friendbot first.');
    }
    const balance = await server.getAssetBalance(address, asset);
    if (!balance.balanceEntry) {
      throw new BadRequestException(`Add a ${asset.code} trustline first`);
    }

    const source = await server.getAccount(issuer.publicKey());
    const tx = new TransactionBuilder(source, {
      fee: '10000',
      networkPassphrase: this.env.STELLAR_NETWORK_PASSPHRASE,
    })
      .addOperation(
        Operation.payment({ destination: address, asset, amount: String(this.env.FAUCET_AMOUNT) }),
      )
      .setTimeout(60)
      .build();
    tx.sign(issuer);

    const sent = await server.sendTransaction(tx);
    if (sent.status === 'ERROR') {
      const detail = sent.errorResult ? JSON.stringify(sent.errorResult.toJSON()) : 'unknown';
      this.logger.warn(`Faucet payment rejected: ${detail}`);
      throw new ServiceUnavailableException('Faucet payment was rejected by the network');
    }
    const final = await server.pollTransaction(sent.hash, {
      attempts: 20,
      sleepStrategy: rpc.LinearSleepStrategy,
    });
    if (final.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
      throw new ServiceUnavailableException(`Faucet payment did not succeed (${final.status})`);
    }

    this.lastGrant.set(address, Date.now());
    this.logger.log(`Sent ${this.env.FAUCET_AMOUNT} ${asset.code} to ${address}`);
    return {
      txHash: sent.hash,
      amount: String(this.env.FAUCET_AMOUNT),
      asset: `${asset.code}:${asset.issuer}`,
    };
  }
}
