import 'dotenv/config';
import 'reflect-metadata';

import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

import { AppModule } from './app.module';
import { loadEnv } from './config/env';
import { setupApp } from './setup-app';

async function bootstrap(): Promise<void> {
  const env = loadEnv();
  const levels = ['error', 'warn', 'log', 'debug', 'verbose'] as const;
  const app = await NestFactory.create(AppModule, {
    logger: levels.slice(0, levels.indexOf(env.LOG_LEVEL) + 1),
  });
  setupApp(app, env);
  await app.listen(env.PORT);
  Logger.log(`Ajo Circles API on http://localhost:${env.PORT} (docs: /docs)`, 'Bootstrap');
}

void bootstrap();
