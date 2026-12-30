import type { NestExpressApplication } from '@nestjs/platform-express';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { createTestApp } from './support/test-app';

const MINUTE_MS = 60 * 1000;

describe('rate limiting (e2e)', () => {
  let app: NestExpressApplication;
  let skippedMs: number;
  let email: string;

  // A new app for each test, because the counters live in its memory.
  beforeEach(async () => {
    skippedMs = 0;
    email = `${randomUUID()}@throttle.test`;
    app = await createTestApp({ throttling: true });

    const realNow = Date.now.bind(Date);
    jest.spyOn(Date, 'now').mockImplementation(() => realNow() + skippedMs);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await app.get(PrismaService).user.deleteMany({ where: { email } });
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  const login = () =>
    http().post('/api/auth/login').send({ email, password: 'wrong password' });
  const register = () =>
    http().post('/api/auth/register').send({
      email,
      password: 'correct horse battery',
      displayName: 'An',
      timezone: 'UTC',
    });

  async function times(
    count: number,
    send: () => request.Test,
  ): Promise<number[]> {
    const statuses: number[] = [];
    for (let i = 0; i < count; i++) {
      statuses.push((await send()).status);
    }
    return statuses;
  }

  it('allows 10 logins a minute, then answers 429 TOO_MANY_REQUESTS', async () => {
    expect(await times(10, login)).toEqual(Array(10).fill(401));

    // Without a trusted proxy, the caller cannot claim another address.
    const res = await login().set('X-Forwarded-For', '203.0.113.7').expect(429);

    expect(res.body).toEqual({
      code: 'TOO_MANY_REQUESTS',
      message: 'Too many requests',
    });
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(55);
    expect(Number(res.headers['retry-after'])).toBeLessThanOrEqual(60);

    skippedMs = MINUTE_MS + 1000;
    await login().expect(401);
  });

  it('allows 5 registrations per 10 minutes', async () => {
    expect(await times(5, register)).toEqual([201, 409, 409, 409, 409]);
    const res = await register().expect(429);
    expect(res.body).toMatchObject({ code: 'TOO_MANY_REQUESTS' });

    skippedMs = 9 * MINUTE_MS;
    await register().expect(429);

    skippedMs = 10 * MINUTE_MS + 1000;
    await register().expect(409);
  });

  it('allows 60 refreshes a minute, then answers 429', async () => {
    const refresh = () => http().post('/api/auth/refresh');

    expect(await times(60, refresh)).toEqual(Array(60).fill(401));
    const res = await refresh().expect(429);

    expect(res.body).toMatchObject({ code: 'TOO_MANY_REQUESTS' });
    expect(res.get('Set-Cookie')).toBeUndefined();

    skippedMs = MINUTE_MS + 1000;
    await refresh().expect(401);
  });

  it('never throttles logout', async () => {
    const logout = () => http().post('/api/auth/logout');

    expect(await times(70, logout)).toEqual(Array(70).fill(204));
  });

  it('does not throttle other routes', async () => {
    await times(11, login);
    await login().expect(429);

    const live = () => http().get('/api/health/live');
    const me = () => http().get('/api/users/me');

    expect(await times(100, live)).toEqual(Array(100).fill(200));
    expect(await times(100, me)).toEqual(Array(100).fill(401));
    await register().expect(201);
  });
});
