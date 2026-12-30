import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { configureApp } from './app.setup';

describe('configureApp', () => {
  it('enables shutdown hooks, so the database is released on SIGTERM', async () => {
    const moduleRef = await Test.createTestingModule({}).compile();
    const app = moduleRef.createNestApplication<NestExpressApplication>({
      logger: false,
      bodyParser: false,
    });
    const enableShutdownHooks = jest
      .spyOn(app, 'enableShutdownHooks')
      .mockReturnThis();

    try {
      configureApp(app);

      expect(enableShutdownHooks).toHaveBeenCalledTimes(1);
    } finally {
      await app.close();
    }
  });
});
