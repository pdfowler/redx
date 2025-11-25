import 'reflect-metadata';

export const ON_INTERVAL_METADATA = Symbol('ON_INTERVAL_METADATA');

export interface OnIntervalHandlerMetadata {
  method: string;
  ms: number;
}

export function OnInterval(ms: number): MethodDecorator {
  return (target, propertyKey) => {
    const existing =
      (Reflect.getMetadata(ON_INTERVAL_METADATA, target) as
        | OnIntervalHandlerMetadata[]
        | undefined) ?? [];
    existing.push({
      method: propertyKey.toString(),
      ms,
    });
    Reflect.defineMetadata(ON_INTERVAL_METADATA, existing, target);
  };
}
