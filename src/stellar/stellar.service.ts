import { Inject, Injectable } from '@nestjs/common';
import { rpc } from '@stellar/stellar-sdk';
import { Client as CircleClient, type Circle as ChainCircle } from 'circle-bindings';

import { ENV, type Env } from '../config/env';

/** Thin wrapper around Stellar RPC and the generated circle contract client. */
@Injectable()
export class StellarService {
  readonly server: rpc.Server;
  readonly circle: CircleClient;

  constructor(@Inject(ENV) private readonly env: Env) {
    this.server = new rpc.Server(env.STELLAR_RPC_URL, {
      allowHttp: env.STELLAR_RPC_URL.startsWith('http://'),
    });
    // Read-only client: simulations need no signer.
    this.circle = new CircleClient({
      contractId: env.CIRCLE_CONTRACT_ID,
      networkPassphrase: env.STELLAR_NETWORK_PASSPHRASE,
      rpcUrl: env.STELLAR_RPC_URL,
      allowHttp: env.STELLAR_RPC_URL.startsWith('http://'),
    });
  }

  get contractId(): string {
    return this.env.CIRCLE_CONTRACT_ID;
  }

  get networkPassphrase(): string {
    return this.env.STELLAR_NETWORK_PASSPHRASE;
  }

  /** Reads a circle straight from the contract. Returns null if it does not exist. */
  async readCircle(circleId: bigint): Promise<ChainCircle | null> {
    const tx = await this.circle.get_circle({ circle_id: circleId });
    const result = tx.result;
    return result.isOk() ? result.unwrap() : null;
  }
}
