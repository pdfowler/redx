import 'reflect-metadata';

import { bootstrapRedx } from '@redxdev/core';

import { AppModule } from './app.module';

async function main(): Promise<void> {
  await bootstrapRedx(AppModule);
}

main().catch((err: unknown) => {
  console.error(err);
});
