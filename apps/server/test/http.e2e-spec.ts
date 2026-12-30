import { Body, Controller, Post } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { z } from 'zod';
import { Public } from '../src/common/decorators/public.decorator';
import type { ApiErrorBody } from '../src/common/filters/api-exception.filter';
import { createTestApp } from './support/test-app';

const nameSchema = z.strictObject({ name: z.string().trim().max(5) });

@Public()
@Controller('test/name')
class NameController {
  @Post()
  create(@Body({ schema: nameSchema }) body: z.infer<typeof nameSchema>) {
    return body;
  }
}

describe('HTTP foundation (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createTestApp({ controllers: [NameController] });
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  async function postError(
    body: string,
    status: number,
    type = 'application/json',
  ): Promise<{ body: ApiErrorBody; text: string }> {
    const res = await http()
      .post('/api/test/name')
      .set('Content-Type', type)
      .send(body)
      .expect(status);
    return { body: res.body as ApiErrorBody, text: res.text };
  }

  it('serves health under /api only', async () => {
    await http().get('/api/health/live').expect(200, { status: 'ok' });
    await http().get('/health/live').expect(404);
  });

  it('passes the parsed value of valid input to the handler', async () => {
    await http()
      .post('/api/test/name')
      .send({ name: '  An  ' })
      .expect(201, { name: 'An' });
  });

  it('reports invalid input without echoing it', async () => {
    const res = await postError('{"name":"hunter2-secret"}', 400);

    expect(res.body).toMatchObject({
      code: 'VALIDATION_ERROR',
      message: 'Invalid request data',
      details: [{ path: 'name', message: expect.any(String) as unknown }],
    });
    expect(res.text).not.toContain('hunter2');
  });

  it('does not echo an unknown field name', async () => {
    const res = await postError('{"name":"An","hunter2":1}', 400);

    expect(res.body.details).toEqual([
      { path: '', message: 'Unrecognized field' },
    ]);
    expect(res.text).not.toContain('hunter2');
  });

  it.each(['{"name": hunter2}', 'hunter2', '{"name":"hunter2'])(
    'answers 400 to malformed JSON without echoing it: %s',
    async (payload) => {
      const res = await postError(payload, 400);

      expect(res.body).toMatchObject({
        code: 'BAD_REQUEST',
        message: 'Malformed request body',
      });
      expect(res.text).not.toContain('hunter2');
    },
  );

  it('keeps 413 for an oversized body', async () => {
    const res = await postError(`{"name":"${'x'.repeat(200_000)}"}`, 413);

    expect(res.body).toMatchObject({
      code: 'PAYLOAD_TOO_LARGE',
      message: 'Request body is too large',
    });
  });

  it('keeps 415 without echoing the charset', async () => {
    const res = await postError('{}', 415, 'application/json; charset=hunter2');

    expect(res.text.toLowerCase()).not.toContain('hunter2');
  });

  it('ignores urlencoded bodies', async () => {
    const res = await postError(
      'name=An',
      400,
      'application/x-www-form-urlencoded',
    );

    expect(res.body.code).toBe('VALIDATION_ERROR');
  });
});
