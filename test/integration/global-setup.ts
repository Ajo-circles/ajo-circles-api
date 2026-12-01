import { execSync } from 'node:child_process';

import 'dotenv/config';
import { Client } from 'pg';

/**
 * Prepares the dedicated test database: applies migrations (non-destructive)
 * and empties the app tables so every run starts clean. Refuses to touch any
 * database whose name does not end in `_test`.
 */
export default async function setup(): Promise<void> {
  const url = process.env.TEST_DATABASE_URL ?? 'postgresql://ajo:ajo@localhost:5432/ajo_test';
  const dbName = new URL(url).pathname.replace(/^\//, '');
  if (!dbName.endsWith('_test')) {
    throw new Error(`Refusing to use "${dbName}": TEST_DATABASE_URL must name a *_test database`);
  }
  process.env.TEST_DATABASE_URL = url;

  execSync('pnpm exec prisma migrate deploy', {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: url },
  });

  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    const { rows } = await client.query<{ tablename: string }>(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`,
    );
    if (rows.length > 0) {
      const tables = rows.map((r) => `"public"."${r.tablename}"`).join(', ');
      await client.query(`TRUNCATE ${tables} RESTART IDENTITY CASCADE`);
    }
  } finally {
    await client.end();
  }
}
