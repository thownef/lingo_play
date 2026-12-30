import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';
import type { Env } from '../../../config/env';
import { AccessTokenService } from './access-token.service';

const secret = 'unit-test-secret-of-at-least-32-chars';

describe('AccessTokenService', () => {
  const jwt = new JwtService();
  const accessTokens = new AccessTokenService(
    jwt,
    new ConfigService<Env, true>({ JWT_ACCESS_SECRET: secret }),
  );
  const user = { userId: randomUUID(), sessionId: randomUUID() };
  const claims = { sub: user.userId, sid: user.sessionId };
  const options = { secret, issuer: 'lingo-play', expiresIn: 60 };

  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');

  it('round-trips the user and session', async () => {
    const token = await accessTokens.sign(user);

    expect(await accessTokens.verify(token)).toEqual(user);
  });

  it('signs with HS256 for 15 minutes', async () => {
    const token = await accessTokens.sign(user);
    const [header = ''] = token.split('.');
    const payload = jwt.decode<{ iat: number }>(token);

    expect(JSON.parse(Buffer.from(header, 'base64url').toString())).toEqual({
      alg: 'HS256',
      typ: 'JWT',
    });
    expect(payload).toEqual({
      ...claims,
      iss: 'lingo-play',
      iat: expect.any(Number) as unknown,
      exp: payload.iat + 15 * 60,
    });
  });

  // Proves that the tokens below are rejected for the reason in their name.
  it('accepts a token built by this test', async () => {
    expect(await accessTokens.verify(jwt.sign(claims, options))).toEqual(user);
  });

  const now = Math.floor(Date.now() / 1000);
  it.each([
    ['expired', jwt.sign(claims, { ...options, expiresIn: -1 })],
    ['wrong secret', jwt.sign(claims, { ...options, secret: `${secret}x` })],
    ['wrong issuer', jwt.sign(claims, { ...options, issuer: 'other' })],
    ['wrong algorithm', jwt.sign(claims, { ...options, algorithm: 'HS512' })],
    ['missing session', jwt.sign({ sub: user.userId }, options)],
    [
      'alg none',
      `${encode({ alg: 'none', typ: 'JWT' })}.` +
        `${encode({ ...claims, iss: 'lingo-play', iat: now, exp: now + 60 })}.`,
    ],
    ['garbage', 'garbage'],
    ['empty', ''],
  ])('rejects %s', async (_case, token) => {
    expect(await accessTokens.verify(token)).toBeNull();
  });
});
