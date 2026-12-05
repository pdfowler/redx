# ReDx energy-price service (opt-in)

This optional Home Assistant adapter reads one numeric price entity and its Recorder history, calls the independent `@redxdev/energy` calculation, and publishes MQTT-discovered sensors. It does not require the ReDx lighting service and **does not control devices unless actions are explicitly configured**. Home Assistant's MQTT integration and recorder must already be running. No account, utility, schedules, prices, or real device IDs are embedded.

## Start locally

From the workspace root, with Node.js 24+ and pnpm:

```sh
pnpm install --frozen-lockfile
pnpm exec tsc -p apps/energy-price-service/tsconfig.json
cp apps/energy-price-service/energy-price.config.example.json /path/to/energy-price.config.json
# Edit that file: HA URL and price sensor are required; select a unique instanceId.
# Store an HA long-lived token in a private file. Never put the token in JSON or Git.
REDX_ENERGY_CONFIG=/path/to/energy-price.config.json \
REDX_HA_TOKEN_FILE=/path/to/ha-token \
node dist/energy-price/apps/energy-price-service/src/main.js
```

Allow the token to read the source, history and configured targets, invoke MQTT publish, and invoke only actions you configure. Use trusted networking; use HTTPS on untrusted networks. A token can access Home Assistant as the user who issued it. JSON logs include entity IDs and non-secret computed prices, but not the token or payload. Secure any logs and credentials according to your environment.

For a container, first compile as above, then from the workspace root build a context containing the compiled tree and Dockerfile:

```sh
mkdir -p /tmp/redx-energy-image/dist
cp -R dist/energy-price/. /tmp/redx-energy-image/dist/
cp apps/energy-price-service/Dockerfile /tmp/redx-energy-image/
docker build -t redx-energy-price:0.0.1 /tmp/redx-energy-image
```

Run the image with `REDX_ENERGY_CONFIG` and `REDX_HA_TOKEN_FILE` pointing to read-only mounts for your configuration and token. A restart policy is advisable. For an actual deployment, pin the image by digest and provide persistent configuration outside the image.

## Price modes and baseline

`mode` defaults to **`recurring`**: use for a small set of repeated prices, such as off-peak and peak. It adds an observed price tier and maximum observed tier. Tier 0 is the lowest observed price, higher indices are more expensive. A tier is a rank over the current lookback window, not a utility's official label; during seasonal or plan changes the window may include old and new prices. A price newly entered into the window is included immediately. A single observed price gives tier 0 and maximum 0—it does not prove an unseen peak exists.

Choose **`frequent`** for prices that change often. It omits the tier entity and removes this instance's retained tier discovery message on startup. Both modes expose the same percentage, calculated as `100 * (current - baseline) / baseline`. The baseline is the configurable, duration-weighted 20th percentile of the last 24 hours by default; this is not a tariff-defined baseline allowance. Each price is weighted by the duration for which it was in effect. Short low-price blips are less influential than a minimum but can still affect the percentile if sufficiently sustained.

The entity names show the configured window. The rate, lookback duration (hours), quantile, minimum valid history coverage, polling interval, maximum source age, threshold, display name, and instance ID are all configurable. Each instance ID must be unique. Changing it creates new HA entities and does not remove discovery data from the old ID. `sourceChanges` may contain `{ "effectiveAt": "2027-01-01T00:00:00-08:00", "entityId": "sensor.other_price" }`; timestamps require a timezone. At cutover the adapter reads the new source's own history.

The default requires 95% window coverage. A stale, unknown, unavailable, nonnumeric or non-finite current price, insufficient history, or baseline at or below zero yields an unavailable percentage and **no device commands**. Price is re-evaluated every polling interval even if the source doesn't change. `maxSourceAgeSeconds` uses the source's `last_updated`: choose a value compatible with its update frequency, especially for a state-only source with long flat periods. If a source supplies `end_time`, an expired interval is treated as stale. When updates stop, MQTT `expire_after` makes sensors unavailable. No absolute tariff policy or schedule is inferred from a signal.

## Optional actions

Actions trigger once on entering a known regime and on process startup. Unknown data leaves devices in their current state. Failed actions retry on the next poll; a later manual device change is respected until the next regime transition. Actions are independent and not transactional. Both modes classify `above` when the percentage is strictly greater than `thresholdPercent`; equality or below is `baseline`.

Example only: the following uses fictitious entity IDs. Omit either list, or use `[]`, to do nothing. A hygrostat turning on controls its own outlet according to humidity; it is not equivalent to forcing the outlet on.

```json
"actions": {
  "above": [
    {"domain":"climate", "service":"turn_off", "entityId":"climate.example_office"},
    {"domain":"humidifier", "service":"turn_off", "entityId":"humidifier.example_stairs"}
  ],
  "baseline": [
    {"domain":"humidifier", "service":"turn_on", "entityId":"humidifier.example_stairs"}
  ]
}
```

`data` is optional service data; the target entity is always the explicit `entityId` and cannot be overridden inside `data`. Choose actions and thresholds appropriate to your equipment; this service does not override thermostat or humidity safety requirements.

## Migration from the home-specific prototype

The prototype's `tiered`, `officeEntityId`, and `humidifierEntityId` fields are rejected rather than silently changing behavior. Set `mode` to `recurring` for `tiered: true` or `frequent` for `false`, and explicitly configure `actions` as above with your own IDs. Set `instanceId` to the intended MQTT namespace; the new topic scheme differs from the prototype and its retained discovery entries may need explicit removal using Home Assistant's MQTT administration. If deployed at home, update and validate the private config before replacing the existing running container, and verify on/off behavior and sensor identities after restart.

## Verify

```sh
pnpm exec tsc -p apps/energy-price-service/tsconfig.json
pnpm exec vitest run apps/energy-price-service/src/*.spec.ts
pnpm exec eslint apps/energy-price-service/src --ext .ts
```

Tests use a simulated HA transport to check discovery, expiry configuration, mode changes, actions, unknown data and retries; real equipment and provider behavior also require live observation. Node 24 is the image/runtime target; the workspace still uses its existing TypeScript 5.9 toolchain pending the project-wide TypeScript 6 migration. Logging is structured JSON to stdout; this MVP has not yet adopted the constitution's default Pino transport, a documented temporary deviation that should be resolved when the shared logging runtime is available.
