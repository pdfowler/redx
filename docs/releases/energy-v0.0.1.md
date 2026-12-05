# Energy module v0.0.1 release and compatibility plan

## Scope

An opt-in TypeScript energy-price library and a separate Home Assistant adapter service. Nothing is loaded into an existing ReDx runtime automatically. The library accepts price changes and returns a duration-weighted percentile baseline, current price relative to that baseline, coverage, and optional observed price ranks. Defaults describe recurring price levels. The adapter reads HA recorder history and uses HA MQTT discovery; consumers opt in explicitly to any device actions.

This is a GitHub release, not an npm registry publication. The release artifact and library documentation provide the installation path. Configuration and credentials are supplied by each deployment; no household entity IDs, tokens, utility schedules, or prices belong in this module.

## Migration and rollback

This is the first public version; there is no stable API to migrate. Existing deployments of the earlier experimental home-specific service must migrate `officeEntityId` and `humidifierEntityId` to explicit per-regime actions, and `tiered` to `mode`, before upgrading. The service must fail closed on legacy action configuration rather than silently discard a policy. Run the new service in isolation or a simulated HA first; retain the old container/image and policy for rollback. Review the adapter README for exact config and shutdown behavior.

## Quality and operational boundaries

- Unit tests exercise percentile, known gaps, nonpositive baselines, optional tiers, and scheduled source changes; integration tests use a fake HA API and do not prove operation of any physical devices.
- Price-source history provides observed coverage, not proof the recorder or upstream source was continuously available. Unknown history and expired current states are excluded where they are observable. Delayed or estimated utility data is unsuitable for live load control without further source-specific validity assurances.
- Price ranks are relative to observations in a rolling window, not utility tariff labels; they can change as old prices expire, and are not appropriate for every continuously changing feed.
- Runtime credentials are loaded from an operator-provided file and must not appear in config, images, tests, or logs. The optional adapter has access to Home Assistant services, so its HA credential should be restricted as far as the HA installation supports.
- During temporary source, recorder, or Home Assistant unavailability, a missing signal causes no action. That means a load may remain in its prior state. No functionality here replaces device safety controls.

## Constitution reconciliation

The repository currently ships TypeScript 5.9 and Node 22 tooling despite its constitution targeting TypeScript 6 and Node 24; this feature does not perform a repo-wide toolchain migration. The pure library has no logging or networking and no TypeBox entity schemas are available in the repository yet. The optional service remains an early adapter; its use of structured console output rather than the future Pino transport is a documented temporary deviation and must be reconciled before claiming full constitution compliance. Source-code generation and externally supplied entity types remain future integration work. These limitations do not change the library's public, typed, reusable boundary.
