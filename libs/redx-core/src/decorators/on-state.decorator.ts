import 'reflect-metadata';

export const ON_STATE_METADATA = Symbol('ON_STATE_METADATA');

export interface OnStateConfig {
  from?: string | string[];
  to?: string | string[];
  ignoreUnchanged?: boolean;
  ignoreUnknown?: boolean;
}

export interface OnStateHandlerMetadata {
  method: string;
  entityId: string;
  config: OnStateConfig;
}

export function OnState(entityId: string, config: OnStateConfig = {}): MethodDecorator {
  return (target, propertyKey) => {
    const existing =
      (Reflect.getMetadata(ON_STATE_METADATA, target) as OnStateHandlerMetadata[] | undefined) ??
      [];
    existing.push({
      method: propertyKey.toString(),
      entityId,
      config,
    });
    Reflect.defineMetadata(ON_STATE_METADATA, existing, target);
  };
}
