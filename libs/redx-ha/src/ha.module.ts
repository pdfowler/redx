import { Module } from '@nestjs/common';

import { EntityStateService } from './entity-state.service.js';
import { HaService } from './ha.service.js';

@Module({
  providers: [EntityStateService, HaService],
  exports: [EntityStateService, HaService],
})
// eslint-disable-next-line @typescript-eslint/no-extraneous-class
export class HaModule {}
