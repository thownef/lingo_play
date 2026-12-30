import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'prisma/config';

const envFile = resolve(__dirname, '../../.env');

// Variables that are already set take precedence over the file.
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // `prisma generate` never connects, so it must also work without a .env.
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
