// Creates .env from .env.example with fresh local secrets.
// Never overwrites an existing .env.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

import { Keypair } from '@stellar/stellar-sdk';

if (existsSync('.env')) {
  console.log('.env already exists; leaving it unchanged.');
  process.exit(0);
}

const env = readFileSync('.env.example', 'utf8')
  .replace(/^AUTH_SERVER_SECRET=.*$/m, `AUTH_SERVER_SECRET=${Keypair.random().secret()}`)
  .replace(/^JWT_SECRET=.*$/m, `JWT_SECRET=${randomBytes(32).toString('hex')}`);
writeFileSync('.env', env);

console.log('Wrote .env with a new AUTH_SERVER_SECRET and JWT_SECRET.');
console.log(
  'The TUSDC faucet stays off until you set TUSDC_ISSUER_SECRET (stellar keys secret ajo-issuer).',
);
