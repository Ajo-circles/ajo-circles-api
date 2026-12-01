import { Networks, StrKey } from '@stellar/stellar-sdk';
import { z } from 'zod';

const bool = z
  .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
  .transform((v) => v === true || v === 'true' || v === '1');

const contractId = z
  .string()
  .refine((v) => StrKey.isValidContract(v), 'must be a contract id (C...)');

const secretKey = z
  .string()
  .refine((v) => StrKey.isValidEd25519SecretSeed(v), 'must be a secret seed (S...)');

const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === '' ? undefined : v), schema.optional());

/**
 * Every environment variable the API reads. `.env.example` documents each one;
 * keep the two in sync.
 */
export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    LOG_LEVEL: z.enum(['error', 'warn', 'log', 'debug', 'verbose']).default('log'),
    /** Comma-separated list of allowed browser origins; the first is used in invite links. */
    WEB_ORIGIN: z.string().default('http://localhost:3000'),

    DATABASE_URL: z.string().min(1),

    STELLAR_NETWORK: z.enum(['testnet', 'mainnet']).default('testnet'),
    STELLAR_RPC_URL: z.string().url().default('https://soroban-testnet.stellar.org'),
    STELLAR_NETWORK_PASSPHRASE: z.string().default(Networks.TESTNET),
    CIRCLE_CONTRACT_ID: contractId,

    INDEXER_ENABLED: bool.default(true),
    /** First ledger to scan when no cursor is stored. Defaults to the oldest ledger RPC retains. */
    INDEXER_START_LEDGER: optional(z.coerce.number().int().positive()),
    INDEXER_POLL_INTERVAL_MS: z.coerce.number().int().min(500).default(5000),
    INDEXER_PAGE_LIMIT: z.coerce.number().int().min(1).max(10000).default(200),

    /** Server signing key for SEP-10-style challenges. Generate with `stellar keys generate`. */
    AUTH_SERVER_SECRET: secretKey,
    AUTH_HOME_DOMAIN: z.string().default('localhost:3000'),
    AUTH_WEB_AUTH_DOMAIN: z.string().default('localhost:4000'),
    AUTH_CHALLENGE_TTL_SECS: z.coerce.number().int().min(60).max(3600).default(300),
    JWT_SECRET: z.string().min(32, 'use at least 32 random characters'),
    JWT_TTL_SECS: z.coerce.number().int().positive().default(86_400),

    MAIL_TRANSPORT: z.enum(['log', 'smtp']).default('log'),
    SMTP_URL: optional(z.string()),
    MAIL_FROM: z.string().default('Ajo Circles <reminders@ajo.local>'),
    REMINDERS_ENABLED: bool.default(true),
    REMINDER_LEAD_HOURS: z.coerce.number().positive().default(24),
    REMINDER_INTERVAL_MS: z.coerce.number().int().min(10_000).default(600_000),

    FAUCET_ENABLED: bool.default(true),
    TUSDC_CONTRACT_ID: optional(contractId),
    TUSDC_ASSET_CODE: z.string().default('TUSDC'),
    TUSDC_ISSUER_SECRET: optional(secretKey),
    FAUCET_AMOUNT: z.coerce.number().positive().default(1000),
    FAUCET_COOLDOWN_SECS: z.coerce.number().int().min(0).default(600),
  })
  .superRefine((env, ctx) => {
    if (env.MAIL_TRANSPORT === 'smtp' && !env.SMTP_URL) {
      ctx.addIssue({
        code: 'custom',
        path: ['SMTP_URL'],
        message: 'required when MAIL_TRANSPORT=smtp',
      });
    }
    if (env.STELLAR_NETWORK === 'mainnet' && env.FAUCET_ENABLED) {
      ctx.addIssue({
        code: 'custom',
        path: ['FAUCET_ENABLED'],
        message: 'the faucet is testnet only',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

export const ENV = Symbol('ENV');

export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    throw new Error(`Invalid environment configuration:\n${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}

/** Origin used to build links that point at the web app. */
export function primaryWebOrigin(env: Env): string {
  return env.WEB_ORIGIN.split(',')[0]?.trim() ?? 'http://localhost:3000';
}
