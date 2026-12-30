import { Controller, Get, type LoggerService } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { createHash, randomUUID } from 'node:crypto';
import { inspect } from 'node:util';
import request, { type Response } from 'supertest';
import { AccessTokenService } from '../src/modules/auth/services/access-token.service';
import type { AuthResponse } from '../src/modules/auth/auth.service';
import {
  CurrentUser,
  type AuthUser,
} from '../src/common/decorators/current-user.decorator';
import { Public } from '../src/common/decorators/public.decorator';
import { SessionService } from '../src/modules/auth/services/session.service';
import type { ApiErrorBody } from '../src/common/filters/api-exception.filter';
import type { Env } from '../src/config/env';
import { Prisma } from '../src/generated/prisma/client';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { UsersService } from '../src/modules/users/users.service';
import { startTcpProxy, type TcpProxy } from './support/tcp-proxy';

const DAY_MS = 24 * 60 * 60 * 1000;
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required: create .env from .env.example');
}

const logged: string[] = [];
const record = (...args: unknown[]) => {
  logged.push(args.map((arg) => inspect(arg, { depth: 10 })).join(' '));
};
const logger: LoggerService = {
  log: record,
  warn: record,
  error: record,
  fatal: record,
  debug: record,
  verbose: record,
};

@Controller('test/guarded')
class GuardedController {
  @Get()
  read(@CurrentUser() user: AuthUser): AuthUser {
    return user;
  }

  @Public()
  @Get('mistake')
  mistake(@CurrentUser() user: AuthUser): AuthUser {
    return user;
  }
}

describe('auth (e2e)', () => {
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
    app = await createTestApp({ controllers: [GuardedController], logger });
    await app.listen(0, '127.0.0.1');
    prisma = app.get(PrismaService);
  });

  beforeEach(() => {
    logged.length = 0;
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

  function newAccount() {
    const email = `${randomUUID()}@auth.test`;
    emails.push(email);
    return {
      email,
      password: `pass phrase ${randomUUID()}`,
      displayName: 'An',
      timezone: 'Asia/Ho_Chi_Minh',
    };
  }

  const post = (path: string, body: object) =>
    request(app.getHttpServer()).post(path).send(body);
  const register = (body: object) => post('/api/auth/register', body);
  const login = (email: string, password: string) =>
    post('/api/auth/login', { email, password });

  async function whileDatabaseIsDown<T>(run: () => Promise<T>): Promise<T> {
    proxy.setMode('refuse');
    try {
      return await run();
    } finally {
      proxy.setMode('forward');
    }
  }

  const authBody = (res: Response) => res.body as AuthResponse;

  function refreshCookie(res: Response): { token: string; attributes: string } {
    const cookies = res.get('Set-Cookie') ?? [];
    expect(cookies).toHaveLength(1);
    const [, token, attributes] =
      /^lingo_refresh=([\w-]{43}); (.*)$/.exec(cookies[0] ?? '') ?? [];
    if (!token || !attributes) {
      throw new Error('No refresh cookie in the response');
    }
    return { token, attributes };
  }

  const findUser = (email: string) =>
    prisma.user.findUniqueOrThrow({
      where: { email },
      include: { sessions: { include: { tokens: true } } },
    });

  it('registers and signs in the new user', async () => {
    const account = newAccount();
    const res = await register(account).expect(201);
    const { accessToken, user } = authBody(res);

    expect(res.body).toEqual({
      accessToken: expect.any(String) as unknown,
      user: {
        id: expect.any(String) as unknown,
        email: account.email,
        displayName: 'An',
        timezone: 'Asia/Ho_Chi_Minh',
        createdAt: expect.stringMatching(/^\d{4}-.*Z$/) as unknown,
      },
    });
    expect(res.headers['cache-control']).toBe('no-store');

    const { attributes } = refreshCookie(res);
    expect(attributes.split('; ')).toEqual(
      expect.arrayContaining(['HttpOnly', 'SameSite=Strict', 'Path=/api/auth']),
    );
    expect(attributes).not.toContain('Secure');

    const { sessions } = await findUser(account.email);
    expect(sessions).toHaveLength(1);
    expect(await app.get(AccessTokenService).verify(accessToken)).toEqual({
      userId: user.id,
      sessionId: sessions[0]?.id,
    });
  });

  it('starts a session of 90 days with a token of 30 days', async () => {
    const account = newAccount();
    const { attributes } = refreshCookie(await register(account).expect(201));
    const session = (await findUser(account.email)).sessions[0];
    const token = session?.tokens[0];
    if (!session || !token) {
      throw new Error('No session was stored');
    }
    const start = session.createdAt.getTime();

    expect(session).toMatchObject({
      generation: 1,
      revokedAt: null,
      rotatedAt: session.createdAt,
      expiresAt: new Date(start + 90 * DAY_MS),
    });
    expect(session.tokens).toHaveLength(1);
    expect(token).toMatchObject({
      generation: 1,
      createdAt: session.createdAt,
      expiresAt: new Date(start + 30 * DAY_MS),
    });
    expect(Math.abs(Date.now() - start)).toBeLessThan(10_000);

    const expires = /Expires=([^;]+)/.exec(attributes)?.[1] ?? '';
    expect(
      Math.abs(Date.parse(expires) - token.expiresAt.getTime()),
    ).toBeLessThan(1000);
  });

  it('registers with a legacy timezone name', async () => {
    // Browsers report Asia/Saigon for Asia/Ho_Chi_Minh.
    const res = await register({
      ...newAccount(),
      timezone: 'Asia/Saigon',
    }).expect(201);

    expect(authBody(res).user.timezone).toBe('Asia/Saigon');
  });

  it('answers 400 to invalid data without echoing it', async () => {
    const res = await register({
      email: 'hunter2',
      password: 'hunt2',
      displayName: '',
      timezone: 'hunter2',
    }).expect(400);
    const { code, details } = res.body as ApiErrorBody;

    expect(code).toBe('VALIDATION_ERROR');
    expect(
      (details as { path: string }[]).map(({ path }) => path).sort(),
    ).toEqual(['displayName', 'email', 'password', 'timezone']);
    expect(res.text).not.toMatch(/hunt(er)?2/);
  });

  it('sets Secure in production', async () => {
    const config = app.get<ConfigService<Env, true>>(ConfigService);
    config.set('NODE_ENV', 'production');

    try {
      const res = await register(newAccount()).expect(201);

      expect(refreshCookie(res).attributes.split('; ')).toContain('Secure');
    } finally {
      config.set('NODE_ENV', 'test');
    }
  });

  it('logs in with a differently cased email', async () => {
    const { email, password, ...account } = newAccount();
    const registered = await register({
      ...account,
      password,
      email: ` ${email.toUpperCase()}`,
    }).expect(201);

    const res = await login(`${email.toUpperCase()} `, password).expect(200);

    expect(authBody(res).user).toEqual(authBody(registered).user);
    expect(authBody(res).user.email).toBe(email);
    expect(res.headers['cache-control']).toBe('no-store');
    // A session of its own: signing out here must not affect the other one.
    expect(refreshCookie(res).token).not.toBe(refreshCookie(registered).token);
    expect((await findUser(email)).sessions).toHaveLength(2);
  });

  it('logs in with the other Unicode form of the password', async () => {
    const account = { ...newAccount(), password: 'mật khẩu tiếng Việt' };
    await register({
      ...account,
      password: account.password.normalize('NFC'),
    }).expect(201);

    await login(account.email, account.password.normalize('NFD')).expect(200);
  });

  it('refuses a urlencoded login, which a form on another site can send', async () => {
    const { email, password, ...account } = newAccount();
    await register({ ...account, email, password }).expect(201);

    const res = await login(email, password).type('form').expect(400);

    expect(res.body).toMatchObject({ code: 'VALIDATION_ERROR' });
    expect(res.get('Set-Cookie')).toBeUndefined();
  });

  it('gives the same 401 for a wrong password and an unknown email', async () => {
    const account = newAccount();
    await register(account).expect(201);

    const responses = [
      await login(account.email, 'not the password').expect(401),
      await login(newAccount().email, account.password).expect(401),
    ];
    const bodies = responses.map((res) => {
      expect(res.get('Set-Cookie')).toBeUndefined();
      return res.body as ApiErrorBody;
    });

    expect(bodies[0]).toEqual({
      code: 'INVALID_CREDENTIALS',
      message: 'Incorrect email or password',
    });
    expect(bodies[1]).toEqual(bodies[0]);
    expect((await findUser(account.email)).sessions).toHaveLength(1);
  });

  it('gives 409 EMAIL_TAKEN for a duplicate', async () => {
    const account = newAccount();
    await register(account).expect(201);

    const res = await register({
      ...account,
      email: account.email.toUpperCase(),
    }).expect(409);

    expect(res.body).toMatchObject({ code: 'EMAIL_TAKEN' });
    expect(res.text).not.toContain(account.email);
    expect(res.get('Set-Cookie')).toBeUndefined();
  });

  it('lets exactly one of two concurrent registrations win', async () => {
    const account = newAccount();

    const responses = await Promise.all([register(account), register(account)]);

    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(await prisma.user.count({ where: { email: account.email } })).toBe(
      1,
    );
  });

  it('leaves no user behind when the session cannot be stored', async () => {
    const account = newAccount();
    const sessions = app.get(SessionService);
    const create = sessions.create.bind(sessions);
    // A session for a user who does not exist: the database refuses it.
    const spy = jest
      .spyOn(sessions, 'create')
      .mockImplementationOnce((_userId, tx) => create(randomUUID(), tx));

    try {
      const res = await register(account).expect(500);

      expect(res.body).toMatchObject({ code: 'INTERNAL_ERROR' });
      expect(res.get('Set-Cookie')).toBeUndefined();
      expect(await prisma.user.count({ where: { email: account.email } })).toBe(
        0,
      );
    } finally {
      spy.mockRestore();
    }

    await register(account).expect(201);
  });

  it('does not report another unique violation as a taken email', async () => {
    const users = app.get(UsersService);
    const input = () => ({
      email: newAccount().email,
      passwordHash: 'not-a-real-hash',
      displayName: 'An',
      timezone: 'UTC',
    });
    const { id } = await users.create(input());

    const error: unknown = await users
      .create({ ...input(), id } as Parameters<UsersService['create']>[0])
      .catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
    expect(error).toMatchObject({ code: 'P2002' });
  });

  it('stores neither the password nor the refresh token in plain text', async () => {
    const account = newAccount();
    const { token } = refreshCookie(await register(account).expect(201));

    const user = await findUser(account.email);
    const stored = JSON.stringify(user);

    expect(stored).not.toContain(account.password);
    expect(stored).not.toContain(token);
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);
    expect(user.sessions[0]?.tokens[0]?.tokenHash).toBe(
      createHash('sha256').update(token).digest('hex'),
    );
  });

  it('writes no password, hash or token to the log or a body', async () => {
    const account = newAccount();
    const wrongPassword = `wrong ${randomUUID()}`;
    const responses = [
      await register(account).expect(201),
      await login(account.email, account.password).expect(200),
      await login(account.email, wrongPassword).expect(401),
      await register(account).expect(409),
    ];
    const signedIn = responses.slice(0, 2);
    const user = await findUser(account.email);

    await whileDatabaseIsDown(async () => {
      responses.push(
        await login(account.email, account.password).expect(500),
        await register(account).expect(500),
      );
    });

    const hidden = [
      account.password,
      wrongPassword,
      'argon2',
      user.passwordHash,
      ...signedIn.map((res) => refreshCookie(res).token),
      ...user.sessions.flatMap(({ tokens }) =>
        tokens.map(({ tokenHash }) => tokenHash),
      ),
    ];
    const log = logged.join('\n');
    // The log is really captured: both failures are in it.
    expect(log.match(/PrismaClient\w+Error/g)?.length).toBeGreaterThan(1);
    for (const secret of [
      ...hidden,
      ...signedIn.map((res) => authBody(res).accessToken),
    ]) {
      expect(log).not.toContain(secret);
    }
    for (const { text } of responses) {
      for (const secret of hidden) {
        expect(text).not.toContain(secret);
      }
    }
  });

  it('answers 500, not 401, when the database is down', async () => {
    const account = newAccount();
    await register(account).expect(201);

    const res = await whileDatabaseIsDown(() =>
      login(account.email, account.password).expect(500),
    );

    expect(res.body).toMatchObject({ code: 'INTERNAL_ERROR' });
    expect(res.get('Set-Cookie')).toBeUndefined();

    await login(account.email, account.password).expect(200);
  });

  it('deletes only this user’s sessions that ended over 30 days ago on login', async () => {
    const account = newAccount();
    const other = newAccount();
    await register(account).expect(201);
    await register(other).expect(201);
    const { id: userId } = await findUser(account.email);
    const { id: otherId } = await findUser(other.email);

    const daysFromNow = (days: number) => new Date(Date.now() + days * DAY_MS);
    const addSession = async (
      owner: string,
      expiresAt: Date,
      revokedAt: Date | null = null,
    ) => {
      const { id } = await prisma.session.create({
        data: { userId: owner, expiresAt, revokedAt },
      });
      return id;
    };
    const deleted = [
      await addSession(userId, daysFromNow(-31)),
      await addSession(userId, daysFromNow(50), daysFromNow(-31)),
    ];
    const kept = [
      await addSession(userId, daysFromNow(-29)),
      await addSession(userId, daysFromNow(50), daysFromNow(-29)),
      await addSession(userId, daysFromNow(50)),
      await addSession(otherId, daysFromNow(-31)),
    ];

    await login(account.email, account.password).expect(200);

    const left = await prisma.session.findMany({
      where: { id: { in: [...deleted, ...kept] } },
    });
    expect(left.map(({ id }) => id).sort()).toEqual([...kept].sort());
    expect(await prisma.session.count({ where: { userId } })).toBe(5);
  });

  describe('access control', () => {
    const get = (path: string, authorization?: string) => {
      const req = request(app.getHttpServer()).get(path);
      return authorization === undefined
        ? req
        : req.set('Authorization', authorization);
    };

    async function signUp() {
      const account = newAccount();
      const { accessToken, user } = authBody(
        await register(account).expect(201),
      );
      return { account, user, authorization: `Bearer ${accessToken}` };
    }

    it('blocks a route that is not marked public', async () => {
      const res = await get('/api/test/guarded').expect(401);

      expect(res.body).toEqual({
        code: 'UNAUTHORIZED',
        message: 'Unauthorized',
      });
    });

    it('gives a guarded route the user and session of the token', async () => {
      const { account, user, authorization } = await signUp();
      const { sessions } = await findUser(account.email);
      const expected = { userId: user.id, sessionId: sessions[0]?.id };

      await get('/api/test/guarded', authorization).expect(200, expected);
      await get(
        '/api/test/guarded',
        authorization.replace('Bearer', 'bearer'),
      ).expect(200, expected);
    });

    it('checks the token without the database', async () => {
      const { authorization } = await signUp();

      await whileDatabaseIsDown(() =>
        get('/api/test/guarded', authorization).expect(200),
      );
    });

    it('fails instead of passing no user to a public route', async () => {
      await get('/api/test/guarded/mistake').expect(500);
    });

    it('keeps health and auth routes public', async () => {
      const { account } = await signUp();
      // Public also means that a bad token does not matter.
      const bad = 'Bearer garbage';

      await get('/api/health/live').expect(200);
      await get('/api/health/live', bad).expect(200);
      await get('/api/health/ready', bad).expect(200);
      await register(newAccount()).set('Authorization', bad).expect(201);
      await login(account.email, account.password)
        .set('Authorization', bad)
        .expect(200);
    });

    it('answers 404, not 401, to an unknown route', async () => {
      await get('/api/unknown').expect(404);
      await get('/api/users/unknown').expect(404);
    });

    it('returns the profile of the token owner only', async () => {
      const first = await signUp();
      const second = await signUp();

      await get('/api/users/me', first.authorization).expect(200, first.user);
      await get('/api/users/me', second.authorization).expect(200, second.user);
      await get(
        `/api/users/me?id=${second.user.id}&userId=${second.user.id}`,
        first.authorization,
      ).expect(200, first.user);
    });

    describe('with a bad token', () => {
      const jwt = new JwtService();
      const encode = (value: object) =>
        Buffer.from(JSON.stringify(value)).toString('base64url');

      const headers = (user: AuthUser) => {
        const claims = { sub: user.userId, sid: user.sessionId };
        const now = Math.floor(Date.now() / 1000);
        const sign = (expiresIn: number) =>
          jwt.sign(claims, {
            secret: process.env.JWT_ACCESS_SECRET ?? '',
            issuer: 'lingo-play',
            expiresIn,
          });
        return {
          valid: `Bearer ${sign(60)}`,
          missing: undefined,
          malformed: 'Bearer garbage',
          'scheme-less': sign(60),
          expired: `Bearer ${sign(-1)}`,
          'alg none':
            `Bearer ${encode({ alg: 'none', typ: 'JWT' })}.` +
            `${encode({ ...claims, iss: 'lingo-play', iat: now, exp: now + 60 })}.`,
        };
      };

      async function headersOfNewUser() {
        const { account, user } = await signUp();
        const { sessions } = await findUser(account.email);
        return headers({ userId: user.id, sessionId: sessions[0]?.id ?? '' });
      }

      // Proves that the tokens below are rejected for the reason in their name.
      it('accepts the valid token built by this test', async () => {
        const { valid } = await headersOfNewUser();

        await get('/api/users/me', valid).expect(200);
      });

      it.each([
        'missing',
        'malformed',
        'scheme-less',
        'expired',
        'alg none',
      ] as const)('rejects a %s token', async (kind) => {
        const header = (await headersOfNewUser())[kind];

        const res = await get('/api/users/me', header).expect(401);

        expect(res.body).toMatchObject({ code: 'UNAUTHORIZED' });
      });
    });

    it('answers 401 when the user was deleted', async () => {
      const { user, authorization } = await signUp();
      await prisma.user.delete({ where: { id: user.id } });

      const res = await get('/api/users/me', authorization).expect(401);

      expect(res.body).toMatchObject({ code: 'UNAUTHORIZED' });
    });
  });
});
