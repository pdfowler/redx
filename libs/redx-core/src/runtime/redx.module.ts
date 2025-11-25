import { DynamicModule, Module, Provider } from '@nestjs/common';

import type { AutomationClass } from '../metadata/automation.metadata';
import { AutomationRunner, REDX_AUTOMATION_CLASSES } from './automation-runner';
import { RedxLogger } from './logger';

// NestJS modules are intentionally static containers.
@Module({})
// eslint-disable-next-line @typescript-eslint/no-extraneous-class
export class RedxModule {
  static register(automationModules: AutomationClass[]): DynamicModule {
    const providers: Provider[] = [
      RedxLogger,
      {
        provide: REDX_AUTOMATION_CLASSES,
        useValue: automationModules,
      },
      AutomationRunner,
    ];

    return {
      module: RedxModule,
      providers,
      exports: [AutomationRunner, RedxLogger],
    };
  }
}
