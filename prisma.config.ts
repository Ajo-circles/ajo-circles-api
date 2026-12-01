import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    // `prisma generate` does not need a database, so fall back to a placeholder.
    url: process.env.DATABASE_URL ?? 'postgresql://ajo:ajo@localhost:5432/ajo',
  },
});
