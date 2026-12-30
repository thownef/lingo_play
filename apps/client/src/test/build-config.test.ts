// @vitest-environment node
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveConfig } from 'vite';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const fromHere = (path: string) =>
  fileURLToPath(new URL(path, import.meta.url));

let repo: string;
let root: string;

// A copy of the layout, so that the developer's own .env is not read.
beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), 'lingo-play-'));
  root = join(repo, 'apps/client');
  mkdirSync(root, { recursive: true });
  copyFileSync(fromHere('../../vite.config.ts'), join(root, 'vite.config.ts'));
  symlinkSync(fromHere('../../../../node_modules'), join(repo, 'node_modules'));
  writeFileSync(join(repo, '.env'), 'NODE_ENV=development\nPORT=4321\n');

  // Vitest sets it, and Vite would keep the value.
  vi.stubEnv('NODE_ENV', undefined);
  vi.stubEnv('VITE_USER_NODE_ENV', undefined);
  vi.stubEnv('PORT', undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(repo, { recursive: true, force: true });
});

const resolveFor = (command: 'build' | 'serve', mode: string) =>
  resolveConfig(
    { root, configFile: join(root, 'vite.config.ts') },
    command,
    mode,
    mode,
  );

it('builds for production whatever NODE_ENV the root .env has', async () => {
  const config = await resolveFor('build', 'production');
  expect(config.isProduction).toBe(true);
  expect(process.env.NODE_ENV).toBe('production');
});

it('takes the API port for the dev server from the root .env', async () => {
  const config = await resolveFor('serve', 'development');
  expect(config.server.proxy).toMatchObject({
    '/api': { target: 'http://127.0.0.1:4321' },
  });
});
