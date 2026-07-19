import 'reflect-metadata';

export const AUTOMATION_MODULE_METADATA = Symbol('AUTOMATION_MODULE_METADATA');

export interface AutomationModuleOptions {
  name?: string;
}

export function AutomationModule(options: AutomationModuleOptions = {}): ClassDecorator {
  return (target) => {
    Reflect.defineMetadata(AUTOMATION_MODULE_METADATA, options, target);
  };
}
