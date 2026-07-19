<!--
Sync Impact Report
- Version change: 0.1.0 -> 0.2.0
- Modified principles: I. TypeScript-Native DX
- Added sections: Core Principles, Engineering Guardrails, Workflow & Quality Gates, Governance
- Removed sections: none
- Templates requiring updates:
  ✅ .specify/templates/plan-template.md
  ✅ .specify/templates/spec-template.md
  ✅ .specify/templates/tasks-template.md
- Follow-ups / TODOs: none
-->

# ReDx Constitution

## Core Principles

### I. TypeScript-Native DX (Non-Negotiable)

All production code, tests, and automation examples MUST be authored in TypeScript 6.x targeting Node.js
24+ with the shared `tsconfig.base.json` configured for NodeNext/ESM output, pnpm lockfiles, and strict
compiler options enabled. Decorators, metadata, and module boundaries MUST preserve the ergonomics described
in `docs/vision.md` so community contributors always interact with modern tooling rather than ad-hoc DSLs
or generated artifacts.

### II. Automations Are Publishable Libraries

Every automation capability ships as a versioned Nx library under the `@redxdev/*` scope, with clear
public APIs, documentation, and automated lint/test gates. New functionality MUST first exist as a
library that can be reused across Home Assistant projects before wiring into runtime applications or
examples—no feature may live only in an app scaffold. This ensures the (future) community consumes the
same primitives published here, enabling outside contributors to build modules in their own repos while
trusting the same contracts and release cadence as the core maintainer.

### III. Typed Contracts & Code Generation

Entity interactions MUST flow through generated TypeBox schemas and the forthcoming `@redxdev/codegen`
tooling. This repo maintains the baseline TypeBox definitions for core Home Assistant domains plus any
ReDx-specific metadata; users then run codegen in their own Home Assistant repo to extend those types with
instance-specific entities that never live upstream. Contributors MUST document how their modules consume
both the shared baseline and the user-generated delta, and manual stringly typed entity usage is prohibited
once a schema exists—even if that schema is produced downstream.

### IV. Runtime Reliability & Test Discipline

Behavioral changes MUST include automated tests (unit for decorators/services, integration for runtime
pipelines, and contract tests for codegen I/O). Red-Green-Refactor is expected: add failing tests, make
them pass, then refactor. Blocking regressions—race conditions, event handler leaks, scheduler failures—must
include reproducible scenarios and mitigation steps before merging.

### V. Observability & Reproducible Delivery

Runtime code MUST emit structured logs via the default Pino transport (never raw `console.*`). Winston or
other adapters MAY be exposed for users who need alternate sinks, but the core runtime must stay on Pino’s
JSON pipeline for performance. Implementations must expose tracing hooks and document any operational knobs
inside `docs/`. Release candidates MUST include upgrade notes, migration guidance, and benchmarks when
performance-sensitive. All automation modules MUST remain deterministic: same inputs yield the same actions,
and telemetry is captured for later replay.

## Engineering Guardrails

- **Platforms**: Node.js 24+, pnpm, Nx, NestJS, and TypeScript 6.x (NodeNext/ESM) are the blessed stack. Any additional
  runtime dependency (Rust, Python, Go) requires an RFC merged into `docs/architecture.md`.
- **Code Layout**: This constitution governs _library_ development inside `libs/`. Each library MUST ship
  its own README, typed surface area, and tests before any starter kit or applied example consumes it.
  Example apps (starter kits, demo projects) will define their own constitutions later.
- **APIs & State**: Entity IDs, service contracts, and schema migrations MUST be documented under
  `docs/` and enforced via TypeBox definitions. Changes that can break external consumers require a plan for
  backward-compatible adapters.
- **Security & Compliance**: Secrets never leave `.env.example` references. PRs that touch authentication,
  remote connectivity, or file IO MUST document threat considerations and logging strategy.

## Workflow & Quality Gates

1. **Plan**: `/speckit.plan` documents technical context, selects the real repo structure, and records the
   Constitution Check gating answers before research begins.
2. **Spec**: `/speckit.specify` prioritizes independently testable user stories, explicitly calling out
   typed-entity requirements and observability hooks derived from the principles above.
3. **Tasks**: `/speckit.tasks` maps each story to concrete file changes, ensuring every runtime addition has
   corresponding tests, docs, and telemetry instrumentation tasks.
4. **Reviews**: Every PR requires (a) constitution compliance checklist, (b) CI proof (pnpm lint, test),
   and (c) release-note drafts when user-visible changes ship.
5. **Releases**: Version bumps MUST follow semantic versioning. Tag names use `vMAJOR.MINOR.PATCH` and
   include summarized migration steps in `docs/roadmap.md` or relevant feature docs.

## Governance

The constitution supersedes ad-hoc contributor preferences. For now @pdfowler is the sole maintainer and
has unilateral authority to ratify changes, merge PRs, and publish releases. Once either (a) three total
maintainers or (b) twenty distinct contributors participate, amendments require:

1. Proposal issue referencing the affected principle(s) and rationale.
2. RFC merged into `docs/vision.md` or `docs/architecture.md` when technical scope changes.
3. Maintainer vote with simple majority; @pdfowler retains the tie-break vote.
4. Constitution version updated per semantic versioning:
   - **MAJOR** for removing or rewriting a principle, or changing governance rights.
   - **MINOR** for new principles/sections or material expansions.
   - **PATCH** for clarifications or typo fixes that do not alter expectations.
5. `LAST_AMENDED_DATE` reflects the merge date; `RATIFICATION_DATE` records the first adoption of the
   constitution.

Compliance reviews occur before each tagged release and again when governance thresholds are met. Until
then, @pdfowler performs spot checks as needed and documents any temporary waivers inside the relevant
plan file.

**Version**: 0.2.0 | **Ratified**: 2026-01-17 | **Last Amended**: 2026-01-17
