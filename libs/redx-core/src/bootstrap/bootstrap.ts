import 'reflect-metadata';

import type { Type } from '@nestjs/common';
import type { INestApplicationContext } from '@nestjs/core';
import { NestFactory } from '@nestjs/core';

export async function bootstrapRedx(appModule: Type): Promise<INestApplicationContext> {
  return NestFactory.createApplicationContext(appModule, {
    logger: ['log', 'error', 'warn'],
  });
}
