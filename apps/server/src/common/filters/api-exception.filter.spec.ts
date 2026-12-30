import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpException,
  Logger,
  Post,
  Res,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { PrismaPg } from '@prisma/adapter-pg';
import type { ServerResponse } from 'node:http';
import request from 'supertest';
import { configureApp } from '../../app.setup';
import { Prisma, PrismaClient } from '../../generated/prisma/client';
import type { ApiErrorBody } from './api-exception.filter';

let databaseError: unknown;

@Controller()
class TestController {
  @Get('database')
  database(): never {
    throw databaseError;
  }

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
  let app: NestExpressApplication;
  let logError: jest.SpyInstance;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [TestController],
    }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({
      logger: false,
      bodyParser: false,
    });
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
    const body = await getError('/api/missing?token=abc', 404);

    expect(body).toEqual({
      code: 'NOT_FOUND',
      message: 'Cannot GET /api/missing',
    });
  });

  it('keeps an explicit code and details', async () => {
    expect(await getError('/api/explicit', 400)).toMatchObject({
      code: 'INVALID_INPUT',
      message: 'Invalid',
      details: ['x'],
    });
  });

  it.each([
    ['/api/default-body', 400, 'BAD_REQUEST', 'Bad input'],
    ['/api/string-body', 418, 'I_AM_A_TEAPOT', 'Short and stout'],
    ['/api/unknown-status', 499, 'HTTP_499', 'Odd'],
  ])('derives the code for %s', async (path, status, code, message) => {
    expect(await getError(path, status)).toMatchObject({ code, message });
  });

  it('moves an array message into details', async () => {
    expect(await getError('/api/message-array', 400)).toMatchObject({
      code: 'BAD_REQUEST',
      message: 'Bad Request Exception',
      details: ['name is required', 'age is invalid'],
    });
  });

  it('keeps the code of a deliberate server error', async () => {
    expect(await getError('/api/unavailable', 503)).toMatchObject({
      code: 'DATABASE_UNAVAILABLE',
      message: 'Database is unavailable',
    });
  });

  it('logs a deliberate 5xx HttpException', async () => {
    await getError('/api/unavailable', 503);

    expect(logError).toHaveBeenCalledTimes(1);
    expect(logError).toHaveBeenCalledWith(
      'Database is unavailable',
      expect.stringContaining('TestController.unavailable'),
    );
  });

  it('does not log a 4xx', async () => {
    await getError('/api/explicit', 400);

    expect(logError).not.toHaveBeenCalled();
  });

  it('hides unexpected errors and logs them with the stack', async () => {
    const res = await request(app.getHttpServer()).get('/api/boom').expect(500);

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

  describe('database errors', () => {
    const clientVersion = 'test';
    const quoting = 'invalid input syntax for type uuid: "sub@mitted"';
    // The shape of the errors that @prisma/adapter-pg throws.
    const driverError = Object.assign(new Error(quoting), {
      name: 'DriverAdapterError',
      cause: {
        kind: 'InvalidInputValue',
        originalCode: '22P02',
        originalMessage: quoting,
      },
    });

    async function logged(error: unknown): Promise<unknown[]> {
      databaseError = error;
      await getError('/api/database', 500);
      expect(logError).toHaveBeenCalledTimes(1);
      return logError.mock.calls[0] as unknown[];
    }

    // The frames must survive, or the log cannot say where it happened.
    const withFrames = (name: string) =>
      expect.stringMatching(
        new RegExp(`^${name}\\n {4}at [^]*:\\d+:\\d+`),
      ) as unknown;

    it('logs a real validation error without its arguments', async () => {
      // Arguments are checked before connecting, so no database is needed.
      const client = new PrismaClient({
        adapter: new PrismaPg({
          connectionString: 'postgresql://u:p@127.0.0.1:1/db',
        }),
      });
      const error: unknown = await client.user
        .create({
          data: {
            email: 'sub@mitted',
            passwordHash: 'HASHVALUE',
            displayName: 'Test',
            timezone: 1 as unknown as string,
          },
        })
        .catch((reason: unknown) => reason);
      await client.$disconnect();
      expect(error).toBeInstanceOf(Prisma.PrismaClientValidationError);
      expect(String(error)).toContain('HASHVALUE');

      const args = await logged(error);

      expect(args).toEqual([
        'PrismaClientValidationError',
        withFrames('PrismaClientValidationError'),
      ]);
      expect(String(args)).not.toMatch(/sub@mitted|HASHVALUE/);
    });

    it('keeps the code, model and constraint of a known error', async () => {
      const args = await logged(
        new Prisma.PrismaClientKnownRequestError(quoting, {
          code: 'P2007',
          clientVersion,
          meta: {
            modelName: 'User',
            driverAdapterError: Object.assign(new Error(quoting), {
              cause: {
                kind: 'UniqueConstraintViolation',
                originalCode: '23505',
                originalMessage: quoting,
                constraint: { index: 'users_email_key' },
              },
            }),
          },
        }),
      );

      expect(args).toEqual([
        'PrismaClientKnownRequestError code=P2007 model=User ' +
          'kind=UniqueConstraintViolation sqlstate=23505 ' +
          'constraint=users_email_key',
        withFrames('PrismaClientKnownRequestError'),
      ]);
      expect(String(args)).not.toContain('sub@mitted');
    });

    it('does not log the fields of a NOT NULL violation', async () => {
      // The adapter reads them from PostgreSQL's detail text, which holds the
      // row: a submitted "Key (...)" passes for a list of columns.
      const args = await logged(
        Object.assign(new Error(quoting), {
          name: 'DriverAdapterError',
          cause: {
            kind: 'NullConstraintViolation',
            originalCode: '23502',
            constraint: { fields: ['sub@mitted'] },
          },
        }),
      );

      expect(args[0]).toBe(
        'DriverAdapterError kind=NullConstraintViolation sqlstate=23502',
      );
      expect(String(args)).not.toContain('sub@mitted');
    });

    it('logs the columns of another violation without an index name', async () => {
      const args = await logged(
        Object.assign(new Error(quoting), {
          name: 'DriverAdapterError',
          cause: {
            kind: 'ForeignKeyConstraintViolation',
            constraint: { fields: ['userId'] },
          },
        }),
      );

      expect(args[0]).toContain("constraint=[ 'userId' ]");
    });

    it.each([
      [
        'PrismaClientUnknownRequestError',
        new Prisma.PrismaClientUnknownRequestError(quoting, { clientVersion }),
        'PrismaClientUnknownRequestError',
      ],
      [
        'PrismaClientInitializationError',
        new Prisma.PrismaClientInitializationError(
          quoting,
          clientVersion,
          'P1000',
        ),
        'PrismaClientInitializationError code=P1000',
      ],
      [
        'DriverAdapterError',
        driverError,
        'DriverAdapterError kind=InvalidInputValue sqlstate=22P02',
      ],
    ])('does not log the message of a %s', async (name, error, summary) => {
      const args = await logged(error);

      expect(args).toEqual([summary, withFrames(name)]);
      expect(String(args)).not.toContain('sub@mitted');
    });

    it('drops every line of a multi-line message', async () => {
      // A submitted value can even look like a stack frame.
      const args = await logged(
        new Prisma.PrismaClientUnknownRequestError(
          'Invalid value:\n  first sub@mitted\n    at sub@mitted:1:1',
          { clientVersion },
        ),
      );

      expect(args[1]).toEqual(withFrames('PrismaClientUnknownRequestError'));
      expect(String(args)).not.toContain('sub@mitted');
    });
  });

  it('logs the content of a thrown value that is not an Error', async () => {
    expect(await getError('/api/non-error', 500)).toMatchObject({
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
      .post('/api/echo')
      .set('Content-Type', 'application/json')
      .send('{"a":')
      .expect(400);

    expect(res.body).toMatchObject({ code: 'BAD_REQUEST' });
    expect(logError).not.toHaveBeenCalled();
  });

  it('does not write again after the response has ended', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/ended')
      .expect(200);

    expect(res.text).toBe('done');
    expect(logError).toHaveBeenCalledTimes(1);
  });

  it('aborts a response that was only partly sent', async () => {
    await expect(
      request(app.getHttpServer()).get('/api/partial'),
    ).rejects.toThrow('aborted');
    expect(logError).toHaveBeenCalledTimes(1);
  });
});
