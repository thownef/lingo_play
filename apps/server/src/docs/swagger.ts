import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { Env } from '../config/env';

/** Development only: these routes bypass Nest's guards. Call before `init`. */
export function setupSwagger(app: NestExpressApplication): void {
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  if (config.get('NODE_ENV', { infer: true }) !== 'development') {
    return;
  }

  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder().setTitle('Lingo Play API').addBearerAuth().build(),
  );
  SwaggerModule.setup('docs', app, document, {
    useGlobalPrefix: true,
    raw: ['json'],
  });
}
