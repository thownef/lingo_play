import type { LoggerService } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { inspect } from 'node:util';
import request, { type Response } from 'supertest';
import { AccessTokenService } from '../src/modules/auth/services/access-token.service';
import type { AuthResponse } from '../src/modules/auth/auth.service';
import type { Env } from '../src/config/env';
import type { Prisma } from '../src/generated/prisma/client';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { UsersService } from '../src/modules/users/users.service';
import { startTcpProxy, type TcpProxy } from './support/tcp-proxy';

const DAY_MS = 24 * 60 * 60 * 1000;
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required: create .env from .env.example');
}

const logged: string[] = [];
const warnings: string[] = [];
const toLine = (args: unknown[]) =>
  args.map((arg) => inspect(arg, { depth: 10 })).join(' ');
const record = (...args: unknown[]) => {
  logged.push(toLine(args));
};
const logger: LoggerService = {
  log: record,
  warn: (...args: unknown[]) => {
    record(...args);
    warnings.push(toLine(args));
  },
  error: record,
  fatal: record,
  debug: record,
  verbose: record,
};

const hash = (token: string) =>
  createHash('sha256').update(token).digest('hex');

describe('refresh and logout (e2e)', () => {
  let proxy: TcpProxy;
  let app: NestExpressApplication;
  let prisma: PrismaService;
  const emails: string[] = [];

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

    // Loading AppModule reads the environment, so load it only now.
    const { createTestApp } =
      jest.requireActual<typeof import('./support/test-app')>(
        './support/test-app',
      );
    app = await createTestApp({ logger });
    await app.listen(0, '127.0.0.1');
    prisma = app.get(PrismaService);
  });

  beforeEach(() => {
    logged.length = 0;
    warnings.length = 0;
  });

  afterEach(async () => {
    await prisma.user.deleteMany({ where: { email: { in: emails } } });
    emails.length = 0;
  });

  afterAll(async () => {
    await app.close();
    await proxy.close();
    process.env.DATABASE_URL = databaseUrl;
  });

  const post = (path: string, cookie?: string) => {
    const req = request(app.getHttpServer()).post(path);
    return cookie === undefined ? req : req.set('Cookie', cookie);
  };
  const refresh = (token: string) =>
    post('/api/auth/refresh', `lingo_refresh=${token}`);
  const logout = (token: string) =>
    post('/api/auth/logout', `lingo_refresh=${token}`);

  function newCookie(res: Response): { token: string; attributes: string[] } {
    const cookies = res.get('Set-Cookie') ?? [];
    expect(cookies).toHaveLength(1);
    const [pair = '', ...attributes] = (cookies[0] ?? '').split('; ');
    const token = /^lingo_refresh=([\w-]{43})$/.exec(pair)?.[1];
    if (!token) {
      throw new Error('No refresh token in the response');
    }
    return { token, attributes };
  }

  const rotate = async (token: string) =>
    newCookie(await refresh(token).expect(200)).token;

  function expectCookieCleared(res: Response): void {
    const cookies = res.get('Set-Cookie') ?? [];
    expect(cookies).toHaveLength(1);
    expect((cookies[0] ?? '').split('; ').sort()).toEqual([
      'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
      'HttpOnly',
      'Path=/api/auth',
      'SameSite=Strict',
      'lingo_refresh=',
    ]);
  }

  async function expectRejected(token: string): Promise<void> {
    const res = await refresh(token).expect(401);

    expect(res.body).toMatchObject({ code: 'INVALID_REFRESH_TOKEN' });
    expect(res.headers['cache-control']).toBe('no-store');
    expectCookieCleared(res);
  }

  async function signUp() {
    const email = `${randomUUID()}@refresh.test`;
    emails.push(email);
    const res = await post('/api/auth/register')
      .send({
        email,
        password: `pass phrase ${randomUUID()}`,
        displayName: 'An',
        timezone: 'Asia/Ho_Chi_Minh',
      })
      .expect(201);
    const { user } = res.body as AuthResponse;
    const { id: sessionId } = await prisma.session.findFirstOrThrow({
      where: { userId: user.id },
    });
    return { user, sessionId, token: newCookie(res).token };
  }

  const findSession = (id: string) =>
    prisma.session.findUniqueOrThrow({ where: { id } });
  const findToken = (token: string) =>
    prisma.refreshToken.findUniqueOrThrow({
      where: { tokenHash: hash(token) },
    });

  async function shiftRotation(sessionId: string, seconds: number) {
    const { rotatedAt } = await findSession(sessionId);
    await prisma.session.update({
      where: { id: sessionId },
      data: { rotatedAt: new Date(rotatedAt.getTime() - seconds * 1000) },
    });
  }

  /**
   * Holds the lock on the session row until every request waits for it, so that
   * they run in the given order. `change` is committed before all of them.
   */
  async function overlap(
    sessionId: string,
    requests: request.Test[],
    change?: (tx: Prisma.TransactionClient) => Promise<unknown>,
  ): Promise<Response[]> {
    const responses: Promise<Response>[] = [];

    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM sessions WHERE id = ${sessionId}::uuid FOR UPDATE`;
      for (const req of requests) {
        responses.push(req.then((res) => res));
        await lockWaiters(responses.length);
      }
      await change?.(tx);
    });
    return Promise.all(responses);
  }

  async function lockWaiters(expected: number): Promise<void> {
    const deadline = Date.now() + 3000;
    let count = 0;
    while (count !== expected) {
      if (Date.now() > deadline) {
        throw new Error(`${count} of ${expected} requests wait for the lock`);
      }
      const [row] = await prisma.$queryRaw<{ count: number }[]>`
        SELECT count(*)::int AS count FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`;
      count = row?.count ?? 0;
    }
  }

  async function whileDatabaseIsDown<T>(run: () => Promise<T>): Promise<T> {
    proxy.setMode('refuse');
    try {
      return await run();
    } finally {
      proxy.setMode('forward');
    }
  }

  describe('refresh', () => {
    it('returns a new access token and a new cookie', async () => {
      const { user, sessionId, token } = await signUp();

      const res = await refresh(token)
        // Public also means that a bad access token does not matter.
        .set('Authorization', 'Bearer garbage')
        .expect(200);
      const cookie = newCookie(res);

      expect(res.body).toEqual({
        accessToken: expect.any(String) as unknown,
        user,
      });
      expect(res.headers['cache-control']).toBe('no-store');
      expect(
        await app
          .get(AccessTokenService)
          .verify((res.body as AuthResponse).accessToken),
      ).toEqual({ userId: user.id, sessionId });
      expect(cookie.token).not.toBe(token);
      expect(cookie.attributes).toEqual(
        expect.arrayContaining([
          'HttpOnly',
          'SameSite=Strict',
          'Path=/api/auth',
        ]),
      );

      const session = await findSession(sessionId);
      const stored = await findToken(cookie.token);
      expect(session).toMatchObject({ generation: 2, revokedAt: null });
      expect(stored).toMatchObject({
        sessionId,
        generation: 2,
        expiresAt: new Date(stored.createdAt.getTime() + 30 * DAY_MS),
      });
      await rotate(cookie.token);
    });

    it('finds the cookie among those of other projects', async () => {
      const { token } = await signUp();

      await post(
        '/api/auth/refresh',
        `other=1; not_lingo_refresh=x; lingo_refresh=${token}; last=%zz`,
      ).expect(200);
    });

    it('lets two concurrent refreshes with one token both succeed', async () => {
      const { sessionId, token } = await signUp();

      const responses = await overlap(sessionId, [
        refresh(token),
        refresh(token),
      ]);

      expect(responses.map(({ status }) => status)).toEqual([200, 200]);
      const tokens = responses.map((res) => newCookie(res).token);
      expect(tokens[0]).not.toBe(tokens[1]);
      expect(await findSession(sessionId)).toMatchObject({
        generation: 2,
        revokedAt: null,
      });
      for (const issued of tokens) {
        expect((await findToken(issued)).generation).toBe(2);
      }
      expect(warnings).toEqual([]);
      await rotate(tokens[0] ?? '');
      await rotate(tokens[1] ?? '');
    });

    it('lets three concurrent refreshes with one token all succeed', async () => {
      const { sessionId, token } = await signUp();

      const responses = await overlap(sessionId, [
        refresh(token),
        refresh(token),
        refresh(token),
      ]);

      expect(responses.map(({ status }) => status)).toEqual([200, 200, 200]);
      const tokens = responses.map((res) => newCookie(res).token);
      expect(new Set(tokens).size).toBe(3);
      expect(await findSession(sessionId)).toMatchObject({
        generation: 2,
        revokedAt: null,
      });
      expect(warnings).toEqual([]);
      for (const issued of tokens) {
        await rotate(issued);
      }
    });

    it.each([
      ['reuse first', ['old', 'newest'], [401, 401]],
      ['refresh first', ['newest', 'old'], [200, 401]],
    ] as const)(
      'revokes the session when reuse races with a refresh: %s',
      async (_name, order, statuses) => {
        const { sessionId, token } = await signUp();
        const tokens = { old: token, newest: await rotate(token) };
        await shiftRotation(sessionId, 11);

        const responses = await overlap(
          sessionId,
          order.map((name) => refresh(tokens[name])),
        );

        expect(responses.map(({ status }) => status)).toEqual(statuses);
        expect((await findSession(sessionId)).revokedAt).not.toBeNull();
        const issued = responses
          .filter(({ status }) => status === 200)
          .map((res) => newCookie(res).token);
        for (const each of [...issued, tokens.newest, tokens.old]) {
          await expectRejected(each);
        }
        expect(warnings).toHaveLength(1);
      },
    );

    it('accepts the previous token again within 10 seconds', async () => {
      const { sessionId, token } = await signUp();
      await rotate(token);
      await shiftRotation(sessionId, 9);
      const before = await findSession(sessionId);

      const replayed = await rotate(token);

      expect(await findSession(sessionId)).toEqual(before);
      expect((await findToken(replayed)).generation).toBe(2);
      await rotate(replayed);
    });

    it('revokes the session when an old token returns after 10 seconds', async () => {
      const { sessionId, token } = await signUp();
      const newest = await rotate(token);
      await shiftRotation(sessionId, 11);

      await expectRejected(token);

      expect((await findSession(sessionId)).revokedAt).not.toBeNull();
      await expectRejected(newest);
    });

    it('detects a thief who replayed inside the window', async () => {
      const { sessionId, token } = await signUp();
      const owner = await rotate(token);
      const thief = await rotate(token);
      const newest = await rotate(owner);
      await shiftRotation(sessionId, 11);

      await expectRejected(thief);

      expect((await findSession(sessionId)).revokedAt).not.toBeNull();
      await expectRejected(newest);
    });

    it('treats a token two generations old as stolen even within 10 seconds', async () => {
      const { sessionId, token } = await signUp();
      const newest = await rotate(await rotate(token));

      await expectRejected(token);

      expect((await findSession(sessionId)).revokedAt).not.toBeNull();
      await expectRejected(newest);
    });

    it('leaves the user’s other sessions alone when it revokes one', async () => {
      const { user, sessionId, token } = await signUp();
      const other = await prisma.session.create({
        data: {
          userId: user.id,
          expiresAt: new Date(Date.now() + DAY_MS),
        },
      });
      await rotate(token);
      await shiftRotation(sessionId, 11);

      await expectRejected(token);

      expect(await findSession(other.id)).toEqual(other);
    });

    it.each([
      'expired token',
      'expired session',
      'unknown',
      'garbage',
      '10 kB',
    ])('rejects %s with 401 and clears the cookie', async (kind) => {
      const { sessionId, token } = await signUp();
      const past = { expiresAt: new Date(Date.now() - 1000) };
      const sent: Record<string, string> = {
        unknown: randomBytes(32).toString('base64url'),
        garbage: '%00%zz"\\,=\u00e9',
        '10 kB': 'x'.repeat(10_000),
      };
      if (kind === 'expired token') {
        await prisma.refreshToken.updateMany({
          where: { sessionId },
          data: past,
        });
      } else if (kind === 'expired session') {
        await prisma.session.update({ where: { id: sessionId }, data: past });
      }

      await expectRejected(sent[kind] ?? token);

      expect((await findSession(sessionId)).revokedAt).toBeNull();
      expect(warnings).toEqual([]);
    });

    it('rejects a request without a cookie', async () => {
      const res = await post('/api/auth/refresh').expect(401);

      expect(res.body).toMatchObject({ code: 'INVALID_REFRESH_TOKEN' });
      expectCookieCleared(res);
    });

    it('rejects the token of a deleted user', async () => {
      const { user, token } = await signUp();
      await prisma.user.delete({ where: { id: user.id } });

      await expectRejected(token);
    });

    it('rejects when the user is deleted right after the rotation', async () => {
      const { token } = await signUp();
      const spy = jest
        .spyOn(app.get(UsersService), 'findById')
        .mockResolvedValueOnce(null);

      try {
        await expectRejected(token);
      } finally {
        spy.mockRestore();
      }
    });

    it('never lets a refresh token outlive its session', async () => {
      const { sessionId, token } = await signUp();
      const expiresAt = new Date(Date.now() + DAY_MS);
      await prisma.session.update({
        where: { id: sessionId },
        data: { expiresAt },
      });

      const responses = [
        await refresh(token).expect(200),
        await refresh(token).expect(200),
      ];

      for (const { token: issued, attributes } of responses.map(newCookie)) {
        expect((await findToken(issued)).expiresAt).toEqual(expiresAt);
        expect(attributes).toContain(`Expires=${expiresAt.toUTCString()}`);
      }
      expect((await findSession(sessionId)).expiresAt).toEqual(expiresAt);
    });

    it('logs reuse with user and session IDs but no token', async () => {
      const { user, sessionId, token } = await signUp();
      const newest = await rotate(token);
      await shiftRotation(sessionId, 11);

      await expectRejected(token);

      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toContain(user.id);
      expect(warnings[0]).toContain(sessionId);

      await expectRejected(token);
      await expectRejected(newest);
      expect(warnings).toHaveLength(1);

      const log = logged.join('\n');
      for (const secret of [token, newest]) {
        expect(log).not.toContain(secret);
        expect(log).not.toContain(hash(secret));
      }
    });

    it('answers 500 and keeps the cookie when the database is down', async () => {
      const { token } = await signUp();

      const res = await whileDatabaseIsDown(() => refresh(token).expect(500));

      expect(res.body).toMatchObject({ code: 'INTERNAL_ERROR' });
      expect(res.get('Set-Cookie')).toBeUndefined();
      expect(logged.join('\n')).not.toContain(token);
      expect(logged.join('\n')).not.toContain(hash(token));
      await rotate(token);
    });
  });

  describe('logout', () => {
    it('refuses the token after logout, even within 10 seconds', async () => {
      const { sessionId, token } = await signUp();
      const newest = await rotate(token);

      await logout(newest).expect(204);

      expect((await findSession(sessionId)).revokedAt).not.toBeNull();
      await expectRejected(newest);
      await expectRejected(token);
    });

    it('does not log a warning for a refresh after logout', async () => {
      const { sessionId, token } = await signUp();
      const newest = await rotate(token);
      await logout(newest).expect(204);
      await shiftRotation(sessionId, 11);

      await expectRejected(newest);
      await expectRejected(token);

      expect(warnings).toEqual([]);
    });

    it('does not survive a logout that races with a refresh: refresh first', async () => {
      const { sessionId, token } = await signUp();

      const [refreshed, loggedOut] = await overlap(sessionId, [
        refresh(token),
        logout(token),
      ]);

      expect(loggedOut?.status).toBe(204);
      expect(refreshed?.status).toBe(200);
      if (refreshed) {
        await expectRejected(newCookie(refreshed).token);
      }
      await expectRejected(token);
      expect(warnings).toEqual([]);
    });

    it('does not survive a logout that races with a refresh: logout first', async () => {
      const { sessionId, token } = await signUp();

      const responses = await overlap(sessionId, [
        logout(token),
        refresh(token),
      ]);

      expect(responses.map(({ status }) => status)).toEqual([204, 401]);
      expect(await prisma.refreshToken.count({ where: { sessionId } })).toBe(1);
      await expectRejected(token);
      expect(warnings).toEqual([]);
    });

    it('refuses a refresh that waited for another refresh and a logout', async () => {
      const { sessionId, token } = await signUp();

      // Both are written here, because PostgreSQL does not keep the order of
      // three requests that wait for one row.
      const [response] = await overlap(sessionId, [refresh(token)], (tx) => {
        const now = new Date();
        return tx.session.update({
          where: { id: sessionId },
          data: { generation: 2, rotatedAt: now, revokedAt: now },
        });
      });

      // `token` is now the previous one, which still works for 10 seconds:
      // only the logout stands in its way.
      expect(response?.status).toBe(401);
      expect(await prisma.refreshToken.count({ where: { sessionId } })).toBe(1);
      expect(warnings).toEqual([]);
    });

    it('revokes the session with an old token too', async () => {
      const { sessionId, token } = await signUp();
      const newest = await rotate(await rotate(token));
      await shiftRotation(sessionId, 11);

      await logout(token).expect(204);

      await expectRejected(newest);
      expect(warnings).toEqual([]);
    });

    it('revokes only the session of the token', async () => {
      const first = await signUp();
      const second = await signUp();

      await logout(first.token).expect(204);

      await rotate(second.token);
    });

    it('logs out with 204 with, without and with an invalid cookie', async () => {
      const { sessionId, token } = await signUp();
      const responses = [
        await logout(token).expect(204),
        await post('/api/auth/logout').expect(204),
        await logout('garbage').expect(204),
        await logout(randomBytes(32).toString('base64url')).expect(204),
      ];
      const { revokedAt } = await findSession(sessionId);
      responses.push(await logout(token).expect(204));

      for (const res of responses) {
        expect(res.text).toBe('');
        expect(res.headers['cache-control']).toBe('no-store');
        expectCookieCleared(res);
      }
      expect((await findSession(sessionId)).revokedAt).toEqual(revokedAt);
    });

    it('accepts an expired token', async () => {
      const { sessionId, token } = await signUp();
      await prisma.refreshToken.updateMany({
        where: { sessionId },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });

      expectCookieCleared(await logout(token).expect(204));

      expect((await findSession(sessionId)).revokedAt).not.toBeNull();
    });

    it('clears with Secure in production', async () => {
      const config = app.get<ConfigService<Env, true>>(ConfigService);
      config.set('NODE_ENV', 'production');

      try {
        for (const res of [
          await post('/api/auth/logout').expect(204),
          await post('/api/auth/refresh').expect(401),
        ]) {
          expect(res.get('Set-Cookie')?.[0]?.split('; ')).toContain('Secure');
        }
      } finally {
        config.set('NODE_ENV', 'test');
      }
    });

    it('answers 500 and keeps the cookie when the database is down', async () => {
      const { token } = await signUp();

      const res = await whileDatabaseIsDown(() => logout(token).expect(500));

      expect(res.body).toMatchObject({ code: 'INTERNAL_ERROR' });
      expect(res.get('Set-Cookie')).toBeUndefined();
      expect(logged.join('\n')).not.toContain(hash(token));
      await logout(await rotate(token)).expect(204);
    });
  });
});
