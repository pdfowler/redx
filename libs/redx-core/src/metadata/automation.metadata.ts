import 'reflect-metadata';

import type { Type } from '@nestjs/common';

import {
  AUTOMATION_MODULE_METADATA,
  type AutomationModuleOptions,
} from '../decorators/automation-module.decorator.js';
import {
  ON_EVENT_METADATA,
  type OnEventHandlerMetadata,
} from '../decorators/on-event.decorator.js';
import {
  ON_INTERVAL_METADATA,
  type OnIntervalHandlerMetadata,
} from '../decorators/on-interval.decorator.js';
import {
  ON_STATE_METADATA,
  type OnStateHandlerMetadata,
} from '../decorators/on-state.decorator.js';

export type AutomationClass<TInstance extends object = object> = Type<TInstance>;

export interface AutomationMetadata<TInstance extends object = object> {
  target: AutomationClass<TInstance>;
  moduleOptions: AutomationModuleOptions;
  stateHandlers: OnStateHandlerMetadata[];
  eventHandlers: OnEventHandlerMetadata[];
  intervalHandlers: OnIntervalHandlerMetadata[];
}

function readMetadata<T>(key: symbol, receiver: object, fallback: T): T {
  return (Reflect.getMetadata(key, receiver) as T | undefined) ?? fallback;
}

export function extractAutomationMetadata<TInstance extends object>(
  target: AutomationClass<TInstance>,
): AutomationMetadata<TInstance> {
  const proto = (target as { prototype: object }).prototype;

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
