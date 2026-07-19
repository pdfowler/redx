# Implementation Plan: Deterministic Room Lighting Policy

**Branch**: `001-room-lighting-policy` | **Date**: 2026-07-18 | **Spec**: [spec.md](spec.md)
**Input**: Deterministic policy ownership for Node-RED-derived room presence and Home Assistant lighting.

## Summary

Provide a pure, timestamped room-lighting reducer with a replaceable command sink. Node-RED remains the sole authority for fused room occupancy; ReDx owns only lighting policy state, grace timing, manual hold, traces, replay, and command emission.

## Technical Context

**Language/Version**: TypeScript 5.9, Node.js 22 (repo current; constitution target needs later reconciliation)
**Primary Dependencies**: Nx, Vitest; no runtime networking dependency in v0.1
**Storage**: Serializable in-memory policy snapshot; durable storage deferred until a live service is enabled
**Testing**: Vitest unit and simulation integration tests
**Target Platform**: Local Node.js process on the Home Assistant LAN
**Project Type**: Nx library
**Performance Goals**: Replay 20 events in under one second; no wall-clock dependency in policy evaluation
**Constraints**: Local-only, deterministic, simulation-first; no LLM inference in the command path
**Scale/Scope**: One household, a small configured room set, one policy owner per room

## Constitution Check

1. **TypeScript-Native DX**: Pass. The feature is strict ESM TypeScript. The existing Node 22/TypeScript 5.9 baseline conflicts with the untracked constitution's future Node 24/TypeScript 6 target; this v0.1 does not pretend to meet a target the repo has not adopted.
2. **Automation as Libraries**: Pass. `libs/redx-presence-lighting` is independently buildable and has no application dependency.
3. **Typed Contracts & Codegen**: Pass with v0.1 exception. Explicit TypeScript contracts isolate opaque output IDs; HA entity codegen is deferred because a state client does not exist yet.
4. **Runtime Reliability & Tests**: Pass. Reducer, snapshot, manual hold, duplicate/stale event, replay, and delivery-failure tests are required in the new library.
5. **Observability & Determinism**: Pass. Every event yields a `DecisionTrace`; command delivery is a separate trace and cannot roll back policy state.

## Project Structure

```text
libs/redx-presence-lighting/
├── src/contracts.ts
├── src/room-lighting-policy.ts
├── src/policy-runtime.ts
├── src/in-memory-lighting-command-sink.ts
└── src/*.spec.ts
specs/001-room-lighting-policy/
├── research.md
├── data-model.md
├── contracts/policy-contract.md
└── quickstart.md
```

**Structure Decision**: The policy is a publishable Nx library. The in-memory sink is the only shipped adapter, keeping future HA WebSocket/MQTT concerns outside the deterministic core.
