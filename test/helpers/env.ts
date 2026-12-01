import { Keypair } from '@stellar/stellar-sdk';

import { loadEnv, type Env } from '../../src/config/env';

export const TEST_SERVER_KEYPAIR = Keypair.random();

/** A valid configuration for tests; override any field per test. */
export function testEnv(overrides: Record<string, string> = {}): Env {
  return loadEnv({
    NODE_ENV: 'test',
    DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://ajo:ajo@localhost:5432/ajo_test',
    CIRCLE_CONTRACT_ID: 'CBG72AWLFSARFQ3D45ZLSDLCVPKE6HKJXJ6ELPUYX5QCDHSKRI2F32KI',
    AUTH_SERVER_SECRET: TEST_SERVER_KEYPAIR.secret(),
    JWT_SECRET: 'test-secret-test-secret-test-secret-0123',
    INDEXER_ENABLED: 'false',
    REMINDERS_ENABLED: 'false',
    FAUCET_ENABLED: 'false',
    WEB_ORIGIN: 'http://localhost:3000',
    ...overrides,
  });
}
