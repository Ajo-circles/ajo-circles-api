import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

import type { Env } from './config/env';

/** Shared by `main.ts` and the integration tests so both run the same app. */
export function setupApp(app: INestApplication, env: Env): INestApplication {
  app.enableCors({ origin: env.WEB_ORIGIN.split(',').map((o) => o.trim()) });
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  app.enableShutdownHooks();

  const config = new DocumentBuilder()
    .setTitle('Ajo Circles API')
    .setDescription(
      'Indexer and REST API for Ajo Circles: rotating savings circles on Stellar Soroban, settled in USDC. ' +
        'Amounts are token base units as decimal strings (7 decimals). ' +
        'Authenticate with GET /auth/challenge then POST /auth/verify.',
    )
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, document, { jsonDocumentUrl: 'docs-json' });
  return app;
}
