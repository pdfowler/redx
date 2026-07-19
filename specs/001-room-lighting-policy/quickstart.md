# Internal v0.1 Quickstart

1. Build and test the policy and local service:

   ```sh
   pnpm nx run-many -t test,lint,build
   ```

2. Copy [the example service configuration](../../apps/presence-lighting-service/presence-lighting.config.example.json) to a local, non-versioned location. The configuration gets its Home Assistant long-lived access token from `REDX_HA_TOKEN`, or from the file named by `REDX_HA_TOKEN_FILE`; never paste that token into JSON. The example entity IDs and hostname are deliberately fictional.

3. Start the local service:

   ```sh
   REDX_HA_TOKEN=... REDX_PRESENCE_LIGHTING_CONFIG=/path/to/presence-lighting.config.json \
     pnpm exec tsx apps/presence-lighting-service/src/main.ts
   ```

   The HA WebSocket bridge subscribes directly to the configured settled occupancy entities and controlled lights. Node-RED remains the producer of those occupancy entities; it does not forward raw PIR/mmWave events or make HTTP calls to ReDx. `POST /events/presence` remains available for deterministic replay and diagnostics.

4. Replay the same event sequence twice against `InMemoryLightingCommandSink`. Compare command IDs and intents. The local service independently injects timestamped ticks to expire grace and snapshots state before it issues the next command.

5. The v0.1 HA sink calls configured REST services. Treat HA light changes as manual overrides only after Node-RED or a future HA WebSocket adapter has correlated and filtered ReDx-originated commands. Never infer manual control directly in the policy.
