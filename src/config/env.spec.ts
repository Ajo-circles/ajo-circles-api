import { Keypair } from '@stellar/stellar-sdk';
import { describe, expect, it } from 'vitest';

import { testEnv } from '../../test/helpers/env';
import { loadEnv, primaryWebOrigin } from './env';

const base = {
  DATABASE_URL: 'postgresql://x',
  CIRCLE_CONTRACT_ID: 'CBG72AWLFSARFQ3D45ZLSDLCVPKE6HKJXJ6ELPUYX5QCDHSKRI2F32KI',
  AUTH_SERVER_SECRET: Keypair.random().secret(),
  JWT_SECRET: 'x'.repeat(32),
};

describe('loadEnv', () => {
  it('applies defaults', () => {
    const env = loadEnv(base);
    expect(env.PORT).toBe(4000);
    expect(env.STELLAR_NETWORK).toBe('testnet');
    expect(env.INDEXER_ENABLED).toBe(true);
    expect(env.INDEXER_START_LEDGER).toBeUndefined();
    expect(env.MAIL_TRANSPORT).toBe('log');
  });

  it('parses booleans and numbers', () => {
    const env = loadEnv({
      ...base,
      INDEXER_ENABLED: '0',
      PORT: '4100',
      INDEXER_START_LEDGER: '123',
    });
    expect(env.INDEXER_ENABLED).toBe(false);
    expect(env.PORT).toBe(4100);
    expect(env.INDEXER_START_LEDGER).toBe(123);
  });

  it('treats empty optional values as unset', () => {
    expect(
      loadEnv({ ...base, TUSDC_ISSUER_SECRET: '', INDEXER_START_LEDGER: '' }).TUSDC_ISSUER_SECRET,
    ).toBeUndefined();
  });

  it('rejects bad keys and short secrets with readable messages', () => {
    expect(() => loadEnv({ ...base, CIRCLE_CONTRACT_ID: 'GABC' })).toThrow(/CIRCLE_CONTRACT_ID/);
    expect(() => loadEnv({ ...base, AUTH_SERVER_SECRET: 'nope' })).toThrow(/AUTH_SERVER_SECRET/);
    expect(() => loadEnv({ ...base, JWT_SECRET: 'short' })).toThrow(/JWT_SECRET/);
  });

  it('requires SMTP_URL for smtp and forbids the faucet on mainnet', () => {
    expect(() => loadEnv({ ...base, MAIL_TRANSPORT: 'smtp' })).toThrow(/SMTP_URL/);
    expect(() => loadEnv({ ...base, STELLAR_NETWORK: 'mainnet' })).toThrow(/testnet only/);
    expect(
      loadEnv({ ...base, STELLAR_NETWORK: 'mainnet', FAUCET_ENABLED: 'false' }).STELLAR_NETWORK,
    ).toBe('mainnet');
  });

  it('uses the first web origin for links', () => {
    expect(primaryWebOrigin(testEnv({ WEB_ORIGIN: 'https://a.example, https://b.example' }))).toBe(
      'https://a.example',
    );
  });
});
