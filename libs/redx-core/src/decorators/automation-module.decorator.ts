import 'reflect-metadata';

export const AUTOMATION_MODULE_METADATA = Symbol('AUTOMATION_MODULE_METADATA');

export interface AutomationModuleOptions {
  name?: string;
}

type AutomationClass = abstract new (...args: never[]) => object;

export function AutomationModule(options: AutomationModuleOptions = {}): ClassDecorator {
  return (target: AutomationClass) => {
    Reflect.defineMetadata(AUTOMATION_MODULE_METADATA, options, target);
  };
}
