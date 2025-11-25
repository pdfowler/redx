import 'reflect-metadata';

export const ON_EVENT_METADATA = Symbol('ON_EVENT_METADATA');

export interface OnEventHandlerMetadata {
  method: string;
  type: string;
}

export function OnEvent(type: string): MethodDecorator {
  return (target, propertyKey) => {
    const existing =
      (Reflect.getMetadata(ON_EVENT_METADATA, target) as OnEventHandlerMetadata[] | undefined) ??
      [];
    existing.push({
      method: propertyKey.toString(),
      type,
    });
    Reflect.defineMetadata(ON_EVENT_METADATA, existing, target);
  };
}
