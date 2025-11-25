import 'reflect-metadata';

import type { Type } from '@nestjs/common';

import {
  AUTOMATION_MODULE_METADATA,
  type AutomationModuleOptions,
} from '../decorators/automation-module.decorator';
import { ON_EVENT_METADATA, type OnEventHandlerMetadata } from '../decorators/on-event.decorator';
import {
  ON_INTERVAL_METADATA,
  type OnIntervalHandlerMetadata,
} from '../decorators/on-interval.decorator';
import { ON_STATE_METADATA, type OnStateHandlerMetadata } from '../decorators/on-state.decorator';

export interface AutomationInstance {
  [method: string]: (...args: unknown[]) => unknown;
}

export type AutomationClass<T extends AutomationInstance = AutomationInstance> = Type<T>;

export interface AutomationMetadata<T extends AutomationInstance = AutomationInstance> {
  target: AutomationClass<T>;
  moduleOptions: AutomationModuleOptions;
  stateHandlers: OnStateHandlerMetadata[];
  eventHandlers: OnEventHandlerMetadata[];
  intervalHandlers: OnIntervalHandlerMetadata[];
}

function readMetadata<T>(key: symbol, receiver: object, fallback: T): T {
  return (Reflect.getMetadata(key, receiver) as T | undefined) ?? fallback;
}

export function extractAutomationMetadata<T extends AutomationInstance>(
  target: AutomationClass<T>,
): AutomationMetadata<T> {
  const proto: AutomationInstance = (target as unknown as { prototype: AutomationInstance })
    .prototype;

  const moduleOptions = readMetadata<AutomationModuleOptions>(
    AUTOMATION_MODULE_METADATA,
    target as unknown as object,
    {},
  );

  const stateHandlers = readMetadata<OnStateHandlerMetadata[]>(ON_STATE_METADATA, proto, []);
  const eventHandlers = readMetadata<OnEventHandlerMetadata[]>(ON_EVENT_METADATA, proto, []);
  const intervalHandlers = readMetadata<OnIntervalHandlerMetadata[]>(
    ON_INTERVAL_METADATA,
    proto,
    [],
  );

  return {
    target,
    moduleOptions,
    stateHandlers,
    eventHandlers,
    intervalHandlers,
  };
}
