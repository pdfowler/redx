# ReDx Roadmap

## Phase 1 — Core + HA Runtime (In Progress)

Goals:

- Nx monorepo
- @redxdev/core functional
- Decorators working
- Metadata extraction
- AutomationRunner
- Basic HA module

Remaining:

- Improve DI
- Expand handler invocation tests
- Harden HA configuration
- Add real examples
- Begin HA WS client

## Phase 2 — Codegen (Next)

Deliverables:

- @redxdev/codegen CLI
- Fetch `/api/states`
- Infer schemas with TypeBox
- Generate entity types
- Generate nested tree
- Update tsconfig paths

Stretch:

- Cache
- Watch mode
- Mock HA server

## Phase 3 — HA WebSocket Engine

Deliverables:

- Full websocket client
- State sync
- Reconnect
- Configurable auth
- Error recovery

## Phase 4 — TypeBox Validation Pipeline

Deliverables:

- Validate incoming states
- Differ schema + rerun codegen
- “strict mode” vs “permissive mode”

## Phase 5 — ReDx Add-on / Studio

Deliverables:

- UI for logs, traces
- Hot reload
- Editor (future)
- Entity explorer

## Phase 6 — Terraform-like IaC

Long-term:

- Manage HA registry
- Declarative device/entity setup
- Drift detection

## Phase 7 — Optional: ReDx Backend Mode

Ideas:

- Run ReDx standalone
- Integrate Zigbee2MQTT directly
- Multi-HA orchestration
