import type { LoggerService, Type } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import type { Env } from '../../src/config/env';
import { setupSwagger } from '../../src/docs/swagger';
import { DatabaseModule } from '../../src/infrastructure/database/database.module';

type TestAppOptions = {
  controllers?: Type[];
  logger?: LoggerService;
  /** Off by default: a test file sends more requests than one IP may. */
  throttling?: boolean;
  nodeEnv?: Env['NODE_ENV'];
};

export async function createTestApp({
  controllers = [],
  logger,
  throttling = false,
  nodeEnv = 'test',
}: TestAppOptions = {}): Promise<NestExpressApplication> {
  const builder = Test.createTestingModule({
    imports: [AppModule, DatabaseModule],
    controllers,
  });
  if (!throttling) {
    builder.overrideGuard(ThrottlerGuard).useValue({ canActivate: () => true });
  }
  const moduleRef = await builder.compile();

  const app = moduleRef.createNestApplication<NestExpressApplication>({
    logger: logger ?? false,
    bodyParser: false,
  });
  // Always set, because the apps of one test file share the configuration.
  app.get<ConfigService<Env, true>>(ConfigService).set('NODE_ENV', nodeEnv);
  configureApp(app);
  setupSwagger(app);
  await app.init();
  return app;
}
