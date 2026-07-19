import 'reflect-metadata';

import type { INestApplicationContext, Type } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

export async function bootstrapRedx(appModule: Type): Promise<INestApplicationContext> {
  return NestFactory.createApplicationContext(appModule, {
    logger: ['log', 'error', 'warn'],
  });
}
