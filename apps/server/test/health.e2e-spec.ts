import { Logger, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { PrismaPg } from '@prisma/adapter-pg';
import request from 'supertest';
import type { App } from 'supertest/types';
import { configureApp } from '../src/app.setup';
import type { Env } from '../src/config/env';
import { PrismaClient } from '../src/generated/prisma/client';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { startTcpProxy, type TcpProxy } from './support/tcp-proxy';

type TimezoneRow = { tz: string };

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required: create .env from .env.example');
}

/** A client with none of the settings that PrismaService adds. */
const plainClient = () =>
  new PrismaClient({
    adapter: new PrismaPg({ connectionString: databaseUrl }),
  });

const readTimezone = (client: PrismaClient) =>
  client.$queryRaw<TimezoneRow[]>`SELECT current_setting('TimeZone') AS tz`;

describe('health (e2e)', () => {
  let proxy: TcpProxy;
  let app: INestApplication<App> | undefined;
  let logWarn: jest.SpyInstance;

  async function startApp(): Promise<INestApplication<App>> {
    // ConfigModule validates the environment as soon as AppModule is loaded,
    // so load it only after DATABASE_URL points at the proxy.
    const { AppModule } =
      jest.requireActual<typeof import('../src/app.module')>(
        '../src/app.module',
      );
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication<INestApplication<App>>({
      logger: false,
    });
    configureApp(app);
    await app.init();
    return app;
  }

  function http() {
    if (!app) {
      throw new Error('The app is not running');
    }
    return request(app.getHttpServer());
  }

  beforeAll(async () => {
    const target = new URL(databaseUrl);
    proxy = await startTcpProxy({
      host: target.hostname,
      port: Number(target.port || 5432),
    });

    const proxied = new URL(databaseUrl);
    proxied.hostname = '127.0.0.1';
    proxied.port = String(proxy.port);
    process.env.DATABASE_URL = proxied.toString();
  });

  beforeEach(() => {
    logWarn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    proxy.setMode('forward');
  });

  afterEach(async () => {
    await app?.close();
    app = undefined;
    logWarn.mockRestore();
  });

  afterAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    await proxy.close();
  });

  it('reports live and ready', async () => {
    await startApp();

    await http().get('/health/live').expect(200, { status: 'ok' });
    await http()
      .get('/health/ready')
      .expect(200, { status: 'ok', checks: { database: 'up' } });
  });

  it('survives a dropped database and recovers', async () => {
    await startApp();
    await http().get('/health/ready').expect(200);

    proxy.setMode('refuse');
    const res = await http().get('/health/ready').expect(503);
    expect(res.body).toMatchObject({
      code: 'DATABASE_UNAVAILABLE',
      message: 'Database is unavailable',
      path: '/health/ready',
    });
    await http().get('/health/live').expect(200);

    proxy.setMode('forward');
    await http().get('/health/ready').expect(200);
  });

  it('recovers when several pooled connections drop at once', async () => {
    const prisma = (await startApp()).get(PrismaService);
    const backends = await Promise.all(
      Array.from(
        { length: 5 },
        () =>
          prisma.$queryRaw<
            { pid: number }[]
          >`SELECT pg_backend_pid() AS pid, pg_sleep(0.05)::text`,
      ),
    );
    expect(new Set(backends.map(([row]) => row?.pid)).size).toBe(5);

    // No failing request in between: the pool itself must notice.
    proxy.setMode('refuse');
    proxy.setMode('forward');

    await http().get('/health/ready').expect(200);
  });

  it('times out when the database hangs, then recovers', async () => {
    await startApp();
    await http().get('/health/ready').expect(200);

    proxy.setMode('hang');
    const startedAt = Date.now();
    await http().get('/health/ready').expect(503);
    expect(Date.now() - startedAt).toBeLessThan(3000);

    proxy.setMode('forward');
    await http().get('/health/ready').expect(200);
  });

  it('answers more parallel probes than the pool has connections', async () => {
    const running = await startApp();
    // One shared listener: supertest would otherwise open and close its own.
    await running.listen(0, '127.0.0.1');
    await http().get('/health/ready').expect(200);

    proxy.setMode('hang');
    const startedAt = Date.now();
    await Promise.all(
      Array.from({ length: 25 }, () => http().get('/health/ready').expect(503)),
    );
    expect(Date.now() - startedAt).toBeLessThan(3000);

    proxy.setMode('forward');
    await http().get('/health/ready').expect(200);
  });

  it('starts while the database is down', async () => {
    proxy.setMode('refuse');
    await startApp();

    await http().get('/health/live').expect(200, { status: 'ok' });
    await http().get('/health/ready').expect(503);
  });

  it('closes within a bound while the database hangs', async () => {
    const running = await startApp();
    await http().get('/health/ready').expect(200);

    // The probe's query stays in flight on the pooled connection.
    proxy.setMode('stall');
    await http().get('/health/ready').expect(503);

    const startedAt = Date.now();
    await running.close();
    app = undefined;
    expect(Date.now() - startedAt).toBeLessThan(8000);
    expect(logWarn).toHaveBeenCalledWith(
      'Database disconnect timed out after 5000 ms',
    );

    // The abandoned query and its timer end when the hooks around this test
    // drop the proxy's connections, so they do not keep Jest running.
  }, 15_000);

  it('uses UTC even when the role defaults to another timezone', async () => {
    const admin = plainClient();
    const control = plainClient();
    // Limited to this database: the role may be shared with other projects.
    const [database] = await admin.$queryRaw<{ name: string }[]>`
      SELECT quote_ident(current_database()) AS name`;
    const alterRole = `ALTER ROLE CURRENT_USER IN DATABASE ${database?.name}`;

    try {
      await admin.$executeRawUnsafe(
        `${alterRole} SET timezone = 'America/New_York'`,
      );
      // Proves that the role default applies to new sessions.
      expect(await readTimezone(control)).toEqual([{ tz: 'America/New_York' }]);

      const prisma = (await startApp()).get(PrismaService);

      expect(await readTimezone(prisma)).toEqual([{ tz: 'UTC' }]);
    } finally {
      try {
        await admin.$executeRawUnsafe(`${alterRole} RESET timezone`);
      } finally {
        await Promise.allSettled([admin.$disconnect(), control.$disconnect()]);
      }
    }
  });

  it('keeps UTC and other options when DATABASE_URL has its own', async () => {
    const url = new URL(databaseUrl);
    url.searchParams.set(
      'options',
      '-c timezone=Asia/Ho_Chi_Minh -c application_name=from_url',
    );
    const prisma = new PrismaService(
      new ConfigService<Env, true>({ DATABASE_URL: url.toString() }),
    );

    try {
      expect(await readTimezone(prisma)).toEqual([{ tz: 'UTC' }]);
      expect(
        await prisma.$queryRaw`SELECT current_setting('application_name') AS name`,
      ).toEqual([{ name: 'from_url' }]);
    } finally {
      await prisma.$disconnect();
    }
  });

  it('applies the server-side timeouts to its sessions', async () => {
    const prisma = (await startApp()).get(PrismaService);

    expect(
      await prisma.$queryRaw`
        SELECT current_setting('statement_timeout') AS statement,
               current_setting('idle_in_transaction_session_timeout') AS idle`,
    ).toEqual([{ statement: '10s', idle: '10s' }]);
  });

  it('never reuses a connection inside a timed-out transaction', async () => {
    // Same order as in PrismaService, only shorter: pg lets the URL override
    // the timeouts from the code.
    const url = new URL(databaseUrl);
    url.searchParams.set('statement_timeout', '200');
    url.searchParams.set('query_timeout', '500');
    const prisma = new PrismaService(
      new ConfigService<Env, true>({ DATABASE_URL: url.toString() }),
    );
    const readSession = (client: Pick<PrismaClient, '$queryRaw'>) =>
      client.$queryRaw<{ pid: number; name: string }[]>`
        SELECT pg_backend_pid() AS pid,
               current_setting('application_name') AS name`;

    try {
      const [before] = await readSession(prisma);

      await expect(
        prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT set_config('application_name', 'inside_tx', true)`;
          expect(await readSession(tx)).toEqual([
            { pid: before?.pid, name: 'inside_tx' },
          ]);
          // Outlasts the query and its ROLLBACK under the client timeout.
          await tx.$queryRaw`SELECT pg_sleep(1.3)::text`;
        }),
      ).rejects.toThrow();

      // The same backend, with the transaction-local setting gone.
      expect(await readSession(prisma)).toEqual([before]);
    } finally {
      await prisma.$disconnect();
    }
  });
});
