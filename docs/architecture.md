# ReDx Architecture

## Overview

This document describes the architecture of ReDx: the monorepo model, the package
division, the runtime system, decorators, metadata extraction, integration with
Home Assistant, and the code generation pipeline.

## Monorepo Structure

ReDx uses Nx for clean modular boundaries:

```
apps/
  example-runtime/
libs/
  redx-core/
  redx-ha/
  redx-codegen/        (future)
  redx-scheduler/      (future)
  redx-addon/          (future)
  redx-types/          (future)
```

Reasons for Nx:

- Cached builds
- Isolated publishable packages
- Ergonomic TS path aliases
- Expandable into future tooling

## Packages

### @redxdev/core

Responsibilities:

- Decorators: `@AutomationModule`, `@OnState`, `@OnEvent`, `@OnInterval`
- Metadata extraction (via reflect-metadata)
- AutomationRunner for dispatch handling
- Logging and error boundaries
- NestJS ApplicationContext bootstrap

### @redxdev/ha

Responsibilities:

- WebSocket integration (future)
- State management via EntityStateService
- Service calls via HaService
- Dispatching into AutomationRunner

### @redxdev/energy (optional)

A deterministic, provider-independent price-analysis library. Applications supply timestamped price observations; the library does not connect to Home Assistant, read secrets, schedule polling, or control devices. A separate optional HA service adapts recorder history and MQTT discovery, with load-control actions configured explicitly by the operator.

### @redxdev/codegen (future)

Responsibilities:

- Generate TypeBox schemas for entities
- Generate nested entity tree
- Produce `@entities` import alias
- Validate incoming HA data at runtime

## Decorator Model

### @AutomationModule

Declares a class containing handlers.

### @OnState(entityId, config)

Triggers when HA entity state changes.
Config supports:

- `from` filter
- `to` filter
- `ignoreUnchanged`
- `ignoreUnknown`

### @OnEvent(type)

Triggers on custom events.

### @OnInterval(ms)

Repeating interval scheduler.

## Automation Lifecycle

1. Load automation classes.
2. Extract metadata.
3. Create instances (via Nest).
4. Register interval handlers.
5. Receive HA websocket events (future).
6. Update internal state.
7. Dispatch state/events into handlers.
8. Log and isolate failures.

## Entity State Handling

EntityStateService retains an in-memory map:

```
entityId -> { state, attributes, last_updated }
```

## Codegen Contract (Future)

`redx generate:entities` will:

- Pull `/api/states`
- Infer domain schemas
- Generate TypeBox schemas
- Generate TS entity types
- Generate nested lookup tree:

```
entities.light.kitchen
entities.binary_sensor.door
```

## Logging

Initial logger is console-based; future work includes:

- Pino adapter
- JSON logs
- Structured tracing
- Integration with ReDx Add-on

## Testing Philosophy

- Decorators: unit tests
- Handlers: unit/integration tests
- Mock HA WebSocket server
- Snapshot tests for generated types
