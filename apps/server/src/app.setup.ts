import { HttpAdapterHost } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ApiExceptionFilter } from './common/filters/api-exception.filter';
import { replaceBodyParserError } from './common/filters/body-parser-error';
import { createValidationPipe } from './common/pipes/validation.pipe';

/** Call before `init`, on an app created with `bodyParser: false`. */
export function configureApp(app: NestExpressApplication): void {
  const { httpAdapter } = app.get(HttpAdapterHost);

  app.setGlobalPrefix('api');
  // JSON only: another site can send urlencoded forms with our cookies.
  app.useBodyParser('json');
  app.use(replaceBodyParserError);
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new ApiExceptionFilter(httpAdapter));
  app.enableShutdownHooks();
}
