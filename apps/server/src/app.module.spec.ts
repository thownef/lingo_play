import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Env } from './config/env';

describe('AppModule', () => {
  const env = { ...process.env };
  const cwd = process.cwd();
  let root: string;

  beforeAll(() => {
    // Run from an empty tree, so that a developer's .env is not read.
    root = mkdtempSync(join(tmpdir(), 'lingo-play-'));
    const appDir = join(root, 'apps', 'api');
    mkdirSync(appDir, { recursive: true });
    process.chdir(appDir);

    delete process.env.PORT;
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = 'postgresql://u:p@localhost:5432/db';
    process.env.JWT_ACCESS_SECRET = 'unit-test-secret-of-at-least-32-chars';
  });

  afterAll(() => {
    process.chdir(cwd);
    rmSync(root, { recursive: true, force: true });
    process.env = env;
  });

  it('provides the validated environment', async () => {
    // ConfigModule validates the environment as soon as AppModule is loaded,
    // so load it only after the variables are set.
    const { AppModule } =
      jest.requireActual<typeof import('./app.module')>('./app.module');
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    try {
      const config = moduleRef.get<ConfigService<Env, true>>(ConfigService);
      // The default, as a number, comes only from validateEnv.
      expect(config.get('PORT', { infer: true })).toBe(3001);
    } finally {
      await moduleRef.close();
    }
  });
});
