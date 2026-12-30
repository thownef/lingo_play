import { Logger } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import type { PrismaService } from '../../infrastructure/database/prisma.service';
import { HealthService } from './health.service';

describe('HealthService', () => {
  const queryRaw = jest.fn<Promise<unknown>, []>();
  const service = new HealthService({
    $queryRaw: queryRaw,
  } as unknown as PrismaService);
  let logWarn: jest.SpyInstance;

  beforeEach(() => {
    queryRaw.mockReset();
    logWarn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });

  afterEach(() => {
    logWarn.mockRestore();
    jest.useRealTimers();
  });

  it('is true when the query succeeds', async () => {
    queryRaw.mockResolvedValue([{ '?column?': 1 }]);
    await expect(service.isDatabaseReachable()).resolves.toBe(true);
    expect(logWarn).not.toHaveBeenCalled();
  });

  it('is false when the query fails', async () => {
    queryRaw.mockRejectedValue(new Error('down'));
    await expect(service.isDatabaseReachable()).resolves.toBe(false);
    expect(logWarn).toHaveBeenCalledTimes(1);
  });

  it('is false when the query hangs', async () => {
    queryRaw.mockReturnValue(new Promise(() => undefined));
    await expect(service.isDatabaseReachable(20)).resolves.toBe(false);
    expect(logWarn).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['succeeds', () => Promise.resolve([])],
    ['fails', () => Promise.reject(new Error('down'))],
  ])('leaves no timer behind when the query %s', async (_name, query) => {
    jest.useFakeTimers();
    queryRaw.mockImplementation(query);

    await service.isDatabaseReachable();

    expect(jest.getTimerCount()).toBe(0);
  });

  it('logs the cause of a driver error without its message', async () => {
    const message = 'password authentication failed for user "lingo"';
    queryRaw.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError(message, {
        code: 'P2010',
        clientVersion: 'test',
        meta: {
          driverAdapterError: new Error(message, {
            cause: { kind: 'AuthenticationFailed', originalCode: '28P01' },
          }),
        },
      }),
    );

    await service.isDatabaseReachable();

    expect(logWarn.mock.calls).toEqual([
      ['Database check failed: P2010 AuthenticationFailed 28P01'],
    ]);
  });
});
