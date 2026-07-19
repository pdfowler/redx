# Feature Specification: Deterministic Room Lighting Policy

**Feature Branch**: `001-room-lighting-policy`
**Created**: 2026-07-18
**Status**: Ready for planning
**Input**: Build the focused internal v0.1 around the room-presence lighting problem.

## User Scenarios & Testing

### User Story 1 - Decide lighting from authoritative room presence (Priority: P1)

As a home operator, I can send an authoritative room-presence update to one policy owner and receive one deterministic lighting intent, so no independent lighting timeout can contradict the presence system.

**Why this priority**: This removes the conflicting-control problem that causes premature shutoffs and lights that never turn off.

**Independent Test**: Replay a sequence of room presence updates and assert the complete decision sequence without a running Home Assistant instance.

**Acceptance Scenarios**:

1. **Given** a vacant room, **When** authoritative presence becomes occupied, **Then** the policy emits its configured normal lighting intent exactly once.
2. **Given** a room in its post-presence grace period, **When** presence returns before the grace period ends, **Then** the policy restores the occupied intent and does not emit off.
3. **Given** presence becomes empty and remains empty through the configured grace period, **Then** the policy emits the configured off intent once.

---

### User Story 2 - Preserve human control and explain every action (Priority: P2)

As a home operator, I can mark a room as manually controlled and inspect why each policy decision occurred, so automation never fights a deliberate lighting choice and failures can be diagnosed from evidence.

**Why this priority**: Trust in automatic lighting depends on preserving manual choices and being able to answer why a command was made.

**Independent Test**: Replay presence and manual-light events, verify that no automatic action occurs during manual hold, then inspect the ordered trace.

**Acceptance Scenarios**:

1. **Given** an occupied room, **When** a manual light change is observed, **Then** automatic actions are suppressed until the room is empty.
2. **Given** any policy transition, **When** its trace is read, **Then** it includes the room, previous and next policy state, event, reason, and intended action.

---

### User Story 3 - Apply decisions through a replaceable Home Assistant boundary (Priority: P3)

As a home operator, I can connect the policy to Home Assistant without embedding device-specific behavior in the policy, so the policy can be simulated before it is enabled live.

**Why this priority**: The v0.1 must be safe to validate locally before it controls real lights.

**Independent Test**: Drive the policy through an in-memory Home Assistant command sink and confirm only the expected scene or light commands are issued.

**Acceptance Scenarios**:

1. **Given** an emitted lighting intent, **When** an HA adapter is attached, **Then** it receives one command containing the configured target and intent data.
2. **Given** a simulated adapter, **When** a recorded event stream is replayed, **Then** it records the same commands in the same order on repeat runs.

### Edge Cases & Determinism Guards

- Duplicate presence events must not produce duplicate actions.
- Out-of-order events must not move a room backward in time or shorten an active grace period.
- A manually changed light must not be overridden while a room remains occupied.
- A transition must be traceable even if an output adapter rejects the command.
- The v0.1 consumes authoritative room state; it does not infer occupancy from raw sensors or adjacent rooms.

## Requirements

### Functional Requirements

- **FR-001**: The system MUST accept named-room presence updates from the existing Node-RED Home Presence system as the sole occupancy authority.
- **FR-002**: The system MUST maintain one persistent policy state per configured room: vacant, occupied, grace, or manual-hold.
- **FR-003**: The system MUST emit only state-transition actions, never repeated commands for an unchanged policy state.
- **FR-004**: The system MUST support a configured normal, grace/accent, and off intent per room.
- **FR-005**: The system MUST suppress automatic lighting while manual-hold applies and clear that hold only after authoritative room vacancy.
- **FR-006**: The system MUST expose a deterministic replay interface and an ordered decision trace for every processed event.
- **FR-007**: The system MUST keep policy evaluation independent from the output adapter and provide an adapter contract for Home Assistant commands.
- **FR-008**: The system MUST reject invalid room configurations and invalid event timestamps without changing policy state.
- **FR-009**: The system MUST preserve the event timestamp that began grace; late or duplicate events may not extend grace.

### Key Entities

- **Room policy configuration**: A room name, output target, normal/grace/off intents, and grace duration.
- **Room policy state**: The durable in-memory state of one room, including policy phase, last event time, and manual-hold status.
- **Policy event**: An authoritative presence update, manual override observation, or timer tick with an event timestamp.
- **Decision trace**: An immutable explanation of an event, state transition, reason, and optional intended action.
- **Lighting command**: The adapter-neutral request to activate one configured lighting intent.

### Typed Entity Contracts

- **TEC-001**: v0.1 MUST use explicit TypeScript contracts for room configuration, events, decisions, and Home Assistant commands.
- **TEC-002**: Entity identifiers are instance-specific configuration in v0.1; generated entity typing is deferred until the Home Assistant state/codegen client exists.
- **TEC-003**: All temporary string entity IDs MUST be isolated to configuration and adapter contracts, not policy logic.

### Observability & Operational Signals

- **OBS-001**: Every accepted event MUST produce a structured decision trace containing room, timestamp, previous phase, next phase, reason, and action when applicable.
- **OBS-002**: Adapter failures MUST be represented in the command result/trace without mutating the already-determined policy decision.
- **OBS-003**: The documented replay procedure MUST reproduce the same action sequence for the same ordered input events.

## Success Criteria

### Measurable Outcomes

- **SC-001**: A replay of at least 20 room events produces an identical ordered action sequence across two runs.
- **SC-002**: Duplicate events produce zero additional lighting actions.
- **SC-003**: A manual override prevents all automatic actions until a subsequent authoritative vacancy event.
- **SC-004**: Every automatic action can be explained from one recorded decision trace without inspecting source code.
- **SC-005**: The policy and its simulated output adapter complete the replay suite in under one second on the local development host.

## Assumptions

- Node-RED continues to own sensor fusion and inter-room occupancy linkage.
- v0.1 begins as a local simulation-safe runtime; live HA WebSocket/MQTT ingestion follows after the policy proves itself against recorded events.
- The existing Home Assistant service surface remains the command authority for actual light/scene calls.
