import { BadRequestException, HttpException, NotFoundException } from '@nestjs/common';
import { Keypair } from '@stellar/stellar-sdk';
import { describe, expect, it } from 'vitest';

import { ALICE } from '../../test/fixtures/events';
import { testEnv } from '../../test/helpers/env';
import type { StellarService } from '../stellar/stellar.service';
import { FaucetController } from './faucet.controller';
import { FaucetService } from './faucet.service';

const issuer = Keypair.random();
const stellar = {} as StellarService;

describe('FaucetService', () => {
  it('is disabled without an issuer key', () => {
    const faucet = new FaucetService(testEnv({ FAUCET_ENABLED: 'true' }), stellar);
    expect(faucet.enabled).toBe(false);
    expect(faucet.issuerAddress).toBeNull();
    expect(() => faucet.checkRequest(ALICE)).toThrow(NotFoundException);
  });

  it('publishes the issuer address but never the secret', () => {
    const env = testEnv({ FAUCET_ENABLED: 'true', TUSDC_ISSUER_SECRET: issuer.secret() });
    const faucet = new FaucetService(env, stellar);
    expect(faucet.enabled).toBe(true);
    const info = new FaucetController(faucet, env).info();
    expect(info).toMatchObject({ enabled: true, assetCode: 'TUSDC', issuer: issuer.publicKey() });
    expect(JSON.stringify(info)).not.toContain(issuer.secret());
  });

  it('validates addresses and enforces the cooldown', () => {
    const faucet = new FaucetService(
      testEnv({
        FAUCET_ENABLED: 'true',
        TUSDC_ISSUER_SECRET: issuer.secret(),
        FAUCET_COOLDOWN_SECS: '60',
      }),
      stellar,
    );
    expect(() => faucet.checkRequest('nope')).toThrow(BadRequestException);
    expect(() => faucet.checkRequest(ALICE, 1_000)).not.toThrow();

    // Simulate a grant at t=1s.
    (faucet as unknown as { lastGrant: Map<string, number> }).lastGrant.set(ALICE, 1_000);
    try {
      faucet.checkRequest(ALICE, 31_000);
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(HttpException);
      expect((err as HttpException).getStatus()).toBe(429);
      expect((err as HttpException).message).toBe('Try again in 30s');
    }
    expect(() => faucet.checkRequest(ALICE, 61_000)).not.toThrow();
  });
});
