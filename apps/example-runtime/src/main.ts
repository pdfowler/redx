import 'reflect-metadata';

import { bootstrapRedx } from '@redxdev/core';

import { AppModule } from './app.module.js';

async function main(): Promise<void> {
  console.info(`🥾 Bootstrapping...`);
  await bootstrapRedx(AppModule);
}

main().catch((err: unknown) => {
  console.error(err);
});
