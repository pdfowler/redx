# ReDx Vision

## Overview

ReDx is a next-generation, TypeScript-native, DX-first automation framework designed
to unify and replace the fragmented ecosystem of Home Assistant automations,
YAML files, Node-RED flows, and Python-based AppDaemon scripts. Its goal is to
offer a modern, ergonomic, and highly maintainable developer experience for smart
home automation while retaining compatibility with Home Assistant.

## Motivation

Home Assistant’s ecosystem is extremely powerful, but its automation tooling is
technically inconsistent:

- YAML automations are verbose and untyped.
- Node-RED flows are difficult to maintain at scale.
- AppDaemon uses Python but lacks typed entity models.
- UI automations provide minimal abstraction capabilities.
- Entity IDs and state structures are “magic strings” with no compile-time safety.

ReDx corrects these deficiencies through:

- TypeScript-first design.
- Strong typing of HA entities via code generation.
- Decorator-based automations.
- A NestJS-based runtime.
- A DX-first philosophy for smart home developers.

## Principles

1. **DX First** – Ergonomics, readability, and tooling come before historical conventions.
2. **TypeScript Native** – ReDx is not a DSL; it is real TypeScript.
3. **Codegen-Centric** – ReDx uses TypeBox schemas and code generation to create a fully typed entity API.
4. **Declarative via Decorators** – Automation logic expressed directly via decorators.
5. **Runtime First** – A solid runtime foundation precedes UI tooling.
6. **HA-Oriented but Not HA-Dependent** – ReDx builds on HA but can grow beyond it.
7. **Composable and Modular** – Automations can be organized in modules, composed, and tested.

## Vision for Developers

ReDx should feel like:

- Writing modern server-side TypeScript (NestJS/Remix-level DX).
- Reusable abstraction layers for shared automation logic.
- Full auto-completion for all entity names and states.
- Easy testing and debugging.

Example:

```ts
@AutomationModule({ name: 'DoorLogic' })
export class DoorLogic {
  @OnState('binary_sensor.side_door', { to: 'on' })
  async onOpen() {
    await this.ha.call('lock', 'lock', { entity_id: 'lock.front_door' });
  }
}
```

## Long-Term Vision

ReDx aims to evolve into:

- **ReDx Runtime** – The automation engine.
- **ReDx Codegen** – The schema + entity tree generator.
- **ReDx Add-on / Studio** – UI for logs, debugging, and traces.
- **ReDx Cloud** – Sync and remote deploy logic.
- **ReDx IaC** – Terraform-like management of HA config.

## What ReDx Is Not

- Not a YAML DSL.
- Not a visual flow tool.
- Not a UI-first system.
- Not intended for non-developers.
