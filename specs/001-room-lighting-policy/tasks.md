# Tasks: Deterministic Room Lighting Policy

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), and [policy contract](contracts/policy-contract.md)

## Phase 1: Setup

- [x] T001 Create the feature branch and specification artifacts under `specs/001-room-lighting-policy/`.
- [x] T002 Create the publishable Nx library manifest and TypeScript/Vitest configuration in `libs/redx-presence-lighting/`.

## Phase 2: Foundational Contracts

- [x] T003 Define typed room configuration, timestamped events, commands, trace, delivery, and snapshot contracts in `libs/redx-presence-lighting/src/contracts.ts`.
- [x] T004 Define the adapter-neutral command sink and simulation-only sink in `libs/redx-presence-lighting/src/in-memory-lighting-command-sink.ts`.

## Phase 3: User Story 1 - Deterministic Occupancy Policy (P1)

**Goal**: Convert authoritative presence updates to exactly one normal/grace/off command per policy transition.

**Independent Test**: Replay the same ordered occupied/grace/empty event sequence twice and compare command intents and IDs.

- [x] T005 [US1] Add reducer transition and stale/duplicate-event tests in `libs/redx-presence-lighting/src/room-lighting-policy.spec.ts`.
- [x] T006 [US1] Implement persistent per-room phase, immutable grace deadline, deterministic command sequence, and traces in `libs/redx-presence-lighting/src/room-lighting-policy.ts`.
- [x] T007 [US1] Add deterministic in-memory delivery test in `libs/redx-presence-lighting/src/policy-runtime.spec.ts`.

## Phase 4: User Story 2 - Manual Hold and Explainability (P2)

**Goal**: Preserve human lighting decisions until the next authoritative vacancy and make all policy decisions inspectable.

**Independent Test**: Replay manual override while occupied, assert no automation during hold, and validate trace/state after vacancy.

- [x] T008 [US2] Add manual-hold, grace-return, and snapshot round-trip tests in `libs/redx-presence-lighting/src/room-lighting-policy.spec.ts`.
- [x] T009 [US2] Implement manual-hold and serializable snapshot/restore behavior in `libs/redx-presence-lighting/src/room-lighting-policy.ts`.

## Phase 5: User Story 3 - Simulation-Safe Delivery (P3)

**Goal**: Deliver adapter-neutral commands without permitting output failures to corrupt policy state.

**Independent Test**: Use a rejecting sink and assert that delivery is recorded as failed while the resulting room phase remains occupied.

- [x] T010 [US3] Add command-delivery failure coverage in `libs/redx-presence-lighting/src/policy-runtime.spec.ts`.
- [x] T011 [US3] Implement delivery result capture and failure isolation in `libs/redx-presence-lighting/src/policy-runtime.ts`.
- [x] T012 [US3] Export the reusable v0.1 surface from `libs/redx-presence-lighting/src/index.ts`.

## Phase 6: Validation and Handoff

- [x] T013 Run the complete project build/lint/test gate after repairing the existing example workspace linking in `apps/example-runtime/package.json` and the pnpm installation.
- [x] T014 Document the replay-first internal workflow in `specs/001-room-lighting-policy/quickstart.md`.
- [x] T015 Add the v0.1 REST command sink in `libs/redx-ha/src/ha-lighting-command-sink.ts` and local Node-RED webhook service in `apps/presence-lighting-service/`; a correlated HA WebSocket/manual-event adapter remains future work.

## Dependencies

`T001-T004` → `T005-T007` → `T008-T009` → `T010-T012` → `T013`.

User stories are independently testable once the contracts exist. US2 and US3 extend the P1 reducer but do not change Node-RED ownership of occupancy.
