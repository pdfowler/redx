import { Module } from '@nestjs/common';
import { RedxModule } from '@redxdev/core';
import { HaModule } from '@redxdev/ha';

import { ExampleAutomation } from './automations/example.automation.js';

@Module({
  imports: [HaModule, RedxModule.register([ExampleAutomation])],
})
// eslint-disable-next-line @typescript-eslint/no-extraneous-class
export class AppModule {}
