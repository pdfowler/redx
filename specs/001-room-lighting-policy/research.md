# Research: Deterministic Room Lighting Policy

## Decision: use a pure, timestamped reducer

**Rationale**: A policy that mutates from wall-clock timers cannot be replayed or safely restored after restart. Presence updates, manual overrides, and explicit time-advance events are enough to reproduce every state transition.

**Alternatives considered**: Per-room `setTimeout` is rejected because restart, duplicate events, and testing obscure the actual grace deadline. An LLM/Ollama control loop is rejected from the command path because it cannot promise deterministic decisions; it may later recommend policy configuration offline.

## Decision: Node-RED stays the occupancy authority

**Rationale**: Existing Node-RED Home Presence already aggregates sensors and room linkage. Re-deriving occupancy in ReDx would recreate the inconsistent timeout ownership that this feature removes.

**Alternatives considered**: Raw motion/mmWave subscriptions are rejected for v0.1 because they duplicate sensor fusion and introduce a competing absence timeout.

## Decision: emit opaque output commands to a replaceable sink

**Rationale**: The policy only knows `outputId` and `normal`, `grace`, or `off`. A simulation sink proves the policy before any physical device is changed. A later HA adapter translates an output route to a scene or light service call.

**Alternatives considered**: Embedding HA entity/service data in policy configuration is rejected because it couples the reducer to device details. REST-only HA control is deferred because it cannot observe manual changes through the same stream.

## Decision: future live adapter uses the HA WebSocket API

**Rationale**: One authenticated WebSocket supports correlated service calls and state events, necessary to distinguish policy commands from candidate manual changes. The adapter must use command-origin correlation and must not assume a raw state change is human intent.

## Decision: manual-hold is safety-biased

**Rationale**: Manual changes suppress automatic commands until a newer authoritative vacancy event. Clearing the hold does not turn lights off, respecting the human's last choice.
