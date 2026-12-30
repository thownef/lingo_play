import type { NestExpressApplication } from '@nestjs/platform-express';
import type { OpenAPIObject } from '@nestjs/swagger';
import request from 'supertest';
import type { Env } from '../src/config/env';
import { createTestApp } from './support/test-app';

describe('API documentation (e2e)', () => {
  let app: NestExpressApplication | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  async function start(nodeEnv: Env['NODE_ENV']) {
    app = await createTestApp({ nodeEnv });
    const server = app.getHttpServer();
    return (path: string) => request(server).get(path);
  }

  it.each(['production', 'test'] as const)(
    'does not exist when NODE_ENV is %s',
    async (nodeEnv) => {
      const get = await start(nodeEnv);

      for (const path of [
        '/api/docs',
        '/api/docs/',
        '/api/docs-json',
        '/api/docs-yaml',
        '/api/docs/swagger-ui-init.js',
        '/api/docs/swagger-ui.css',
      ]) {
        await get(path).expect(404);
      }
    },
  );

  it('opens without a token in development', async () => {
    const get = await start('development');

    const page = await get('/api/docs').expect(200);
    expect(page.type).toBe('text/html');
    await get('/api/docs/swagger-ui-init.js').expect(200);
    await get('/api/docs/swagger-ui-bundle.js').expect(200);
  });

  it('describes the routes, their bodies and which ones need a token', async () => {
    const get = await start('development');
    const res = await get('/api/docs-json').expect(200);
    const { paths, components } = res.body as OpenAPIObject;

    expect(Object.keys(paths).sort()).toEqual([
      '/api/auth/login',
      '/api/auth/logout',
      '/api/auth/refresh',
      '/api/auth/register',
      '/api/health/live',
      '/api/health/ready',
      '/api/users/me',
    ]);
    expect(components?.securitySchemes).toEqual({
      bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    });
    expect(paths['/api/users/me']?.get?.security).toEqual([{ bearer: [] }]);
    expect(paths['/api/auth/login']?.post?.security).toBeUndefined();

    expect(paths['/api/auth/register']?.post?.requestBody).toMatchObject({
      required: true,
      content: {
        'application/json': {
          schema: {
            type: 'object',
            required: ['email', 'password', 'displayName', 'timezone'],
            properties: {
              email: { type: 'string' },
              password: { type: 'string', minLength: 6, maxLength: 128 },
              displayName: { type: 'string', minLength: 1, maxLength: 50 },
              timezone: { type: 'string' },
            },
          },
        },
      },
    });
    expect(paths['/api/auth/login']?.post?.requestBody).toMatchObject({
      content: {
        'application/json': { schema: { required: ['email', 'password'] } },
      },
    });
  });

  it('holds no configuration values', async () => {
    const get = await start('development');
    const { JWT_ACCESS_SECRET: secret, DATABASE_URL: url } = process.env;
    if (!secret || !url) {
      throw new Error('JWT_ACCESS_SECRET and DATABASE_URL are required');
    }

    for (const path of ['/api/docs-json', '/api/docs/swagger-ui-init.js']) {
      const { text } = await get(path).expect(200);
      // Not toContain, which would print the value when it fails.
      expect(text.includes(secret)).toBe(false);
      expect(text.includes(new URL(url).host)).toBe(false);
    }
  });
});
