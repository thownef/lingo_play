import type { INestApplication } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { ApiExceptionFilter } from './common/http/api-exception.filter';

/** Setup shared by the server process and the tests. Call before `init`. */
export function configureApp(app: INestApplication): void {
  const { httpAdapter } = app.get(HttpAdapterHost);

  app.useGlobalFilters(new ApiExceptionFilter(httpAdapter));
  app.enableShutdownHooks();
}
