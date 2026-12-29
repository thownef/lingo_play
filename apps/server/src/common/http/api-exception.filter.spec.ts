import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpException,
  INestApplication,
  Logger,
  Post,
  Res,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { ServerResponse } from 'node:http';
import type { App } from 'supertest/types';
import request from 'supertest';
import { configureApp } from '../../app.setup';
import type { ApiErrorBody } from './api-exception.filter';

@Controller()
class TestController {
  @Get('explicit')
  explicit(): never {
    throw new BadRequestException({
      code: 'INVALID_INPUT',
      message: 'Invalid',
      details: ['x'],
    });
  }

  @Get('default-body')
  defaultBody(): never {
    throw new BadRequestException('Bad input');
  }

  @Get('string-body')
  stringBody(): never {
    throw new HttpException('Short and stout', 418);
  }

  @Get('message-array')
  messageArray(): never {
    throw new BadRequestException(['name is required', 'age is invalid']);
  }

  @Get('unknown-status')
  unknownStatus(): never {
    throw new HttpException('Odd', 499);
  }

  @Get('unavailable')
  unavailable(): never {
    throw new ServiceUnavailableException({
      code: 'DATABASE_UNAVAILABLE',
      message: 'Database is unavailable',
    });
  }

  @Get('boom')
  boom(): never {
    throw new Error('password=secret');
  }

  @Get('non-error')
  nonError(): never {
    // eslint-disable-next-line @typescript-eslint/only-throw-error
    throw { reason: 'quota', limit: 3 };
  }

  @Get('ended')
  ended(@Res() res: ServerResponse): never {
    res.end('done');
    throw new Error('after end');
  }

  @Get('partial')
  partial(@Res() res: ServerResponse): never {
    res.write('partial');
    throw new Error('mid stream');
  }

  @Post('echo')
  echo(@Body() body: unknown): unknown {
    return body;
  }
}

describe('ApiExceptionFilter', () => {
  let app: INestApplication<App>;
  let logError: jest.SpyInstance;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [TestController],
    }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    configureApp(app);
    await app.init();
  });

  beforeEach(() => {
    logError = jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });

  afterEach(() => {
    logError.mockRestore();
  });

  afterAll(async () => {
    await app.close();
  });

  async function getError(path: string, status: number): Promise<ApiErrorBody> {
    const res = await request(app.getHttpServer()).get(path).expect(status);
    return res.body as ApiErrorBody;
  }

  it('formats unknown routes', async () => {
    const body = await getError('/missing?token=abc', 404);

    expect(body).toMatchObject({
      statusCode: 404,
      code: 'NOT_FOUND',
      message: 'Cannot GET /missing',
      path: '/missing',
    });
    expect(new Date(body.timestamp).toISOString()).toBe(body.timestamp);
    expect(body).not.toHaveProperty('details');
  });

  it('keeps an explicit code and details', async () => {
    expect(await getError('/explicit', 400)).toMatchObject({
      code: 'INVALID_INPUT',
      message: 'Invalid',
      details: ['x'],
    });
  });

  it.each([
    ['/default-body', 400, 'BAD_REQUEST', 'Bad input'],
    ['/string-body', 418, 'I_AM_A_TEAPOT', 'Short and stout'],
    ['/unknown-status', 499, 'HTTP_499', 'Odd'],
  ])('derives the code for %s', async (path, status, code, message) => {
    expect(await getError(path, status)).toMatchObject({ code, message });
  });

  it('moves an array message into details', async () => {
    expect(await getError('/message-array', 400)).toMatchObject({
      code: 'BAD_REQUEST',
      message: 'Bad Request Exception',
      details: ['name is required', 'age is invalid'],
    });
  });

  it('keeps the code of a deliberate server error', async () => {
    expect(await getError('/unavailable', 503)).toMatchObject({
      code: 'DATABASE_UNAVAILABLE',
      message: 'Database is unavailable',
    });
    expect(logError).not.toHaveBeenCalled();
  });

  it('hides unexpected errors and logs them with the stack', async () => {
    const res = await request(app.getHttpServer()).get('/boom').expect(500);

    expect(res.body).toMatchObject({
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
    });
    expect(res.text).not.toContain('secret');
    expect(logError).toHaveBeenCalledWith(
      'password=secret',
      expect.stringContaining('TestController.boom'),
    );
  });

  it('logs the content of a thrown value that is not an Error', async () => {
    expect(await getError('/non-error', 500)).toMatchObject({
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
    });
    expect(logError).toHaveBeenCalledWith(
      'Non-error value thrown',
      "{ reason: 'quota', limit: 3 }",
    );
  });

  it('answers malformed JSON with a 400', async () => {
    const res = await request(app.getHttpServer())
      .post('/echo')
      .set('Content-Type', 'application/json')
      .send('{"a":')
      .expect(400);

    expect(res.body).toMatchObject({
      statusCode: 400,
      code: 'BAD_REQUEST',
      path: '/echo',
    });
    expect(logError).not.toHaveBeenCalled();
  });

  it('does not write again after the response has ended', async () => {
    const res = await request(app.getHttpServer()).get('/ended').expect(200);

    expect(res.text).toBe('done');
    expect(logError).toHaveBeenCalledTimes(1);
  });

  it('aborts a response that was only partly sent', async () => {
    await expect(request(app.getHttpServer()).get('/partial')).rejects.toThrow(
      'aborted',
    );
    expect(logError).toHaveBeenCalledTimes(1);
  });
});
