# ReDx — TypeScript-First Automation Framework for Home Assistant

ReDx is a **DX-first**, **TypeScript-native**, **code-generation-powered** automation framework
designed to replace Home Assistant YAML automations, Node-RED flows, and Python AppDaemon scripts.

ReDx brings modern development ergonomics—decorators, strict typing, codegen, modularity,
and testing—to the smart home automation ecosystem.

---

# ✨ Features

- **TypeScript-first design**  
  Real code, real typing, real developer experience.

- **Decorator-based automations**

  ```ts
  @OnState('binary_sensor.side_door', { to: 'on' })
  onDoorOpen() {}
  ```

- **Modular architecture via NestJS**  
  Reusable automation modules with DI support.

- **Codegen-powered typed entities (future)**  
  Auto-generate TypeBox schemas + nested entity tree:

  ```ts
  entities.light.kitchen.state; // fully typed
  ```

- **Home Assistant integration layer**  
  Real-time WebSocket state updates (in progress).

- **Clean Nx monorepo structure**  
  Publishable packages under the `@redxdev/*` scope.

---

# 📦 Packages

ReDx is structured as a multi-package workspace:

```
libs/
  redx-core/      → @redxdev/core
  redx-ha/        → @redxdev/ha
  redx-energy/    → @redxdev/energy (optional)
  redx-codegen/   → (future)
  redx-addon/     → (future UI)
apps/
  example-runtime/
docs/
  vision.md
  architecture.md
  roadmap.md
```

## `@redxdev/core`

The automation runtime, decorators, metadata extractor, and automation scheduler.

## `@redxdev/ha`

Home Assistant service layer, entity state store, and (future) WebSocket engine.

## `@redxdev/energy` (optional)

Provider-independent electricity price baselines and observed price levels, with no Home Assistant or runtime dependency. See the [energy library](libs/redx-energy/README.md) and the [optional HA service](apps/energy-price-service/README.md).

## `@redxdev/codegen` _(coming soon)_

TypeBox schema generator + fully typed entity tree creation.

---

# 🚀 Getting Started

Clone the repo and install dependencies (this workspace is pnpm-managed):

```sh
pnpm install
```

Run the example:

```sh
pnpm start:example
```

You should see periodic interval logs and automation bootstrap messages.

---

# 🧠 Example Automation

```ts
@AutomationModule({ name: 'DoorLogic' })
export class DoorLogic {
  @OnInterval(60000)
  onTick() {
    console.log('Every minute');
  }

  @OnState('binary_sensor.side_door', { to: 'on', ignoreUnchanged: true })
  async onSideDoorOpened(oldState, newState) {
    console.log('Side door opened!', { oldState, newState });
  }
}
```

---

# 📘 Documentation

- [`docs/vision.md`](./docs/vision.md) — _Why ReDx exists and the guiding philosophy_
- [`docs/architecture.md`](./docs/architecture.md) — _Deep technical architecture_
- [`docs/roadmap.md`](./docs/roadmap.md) — _Development plan and future phases_

---

# 🗺 Roadmap Snapshot

- **Phase 1** — Core + HA Runtime (in progress)
- **Phase 2** — Entity Codegen
- **Phase 3** — Home Assistant WebSocket Engine
- **Phase 4** — TypeBox validation pipeline
- **Phase 5** — ReDx Add-on / Studio
- **Phase 6** — Terraform-style Home Assistant IaC
- **Phase 7** — Optional ReDx-native automation backend

---

# 🤝 Contributing

ReDx is in active early development and welcomes contributions.
Please review:

- `docs/architecture.md`
- `docs/vision.md`
- `docs/roadmap.md`

Before submitting PRs.

---

# 📜 License

MIT
