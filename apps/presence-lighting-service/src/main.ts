import { HaWebSocketPolicyBridge } from '@redxdev/ha';
import type {
  CommandDelivery,
  LightingCommand,
  LightingCommandSink,
} from '@redxdev/presence-lighting';
import { RoomLightingPolicy, RoomLightingPolicyRuntime } from '@redxdev/presence-lighting';

import { loadConfig } from './config.js';
import { createPresenceLightingServer } from './server.js';
import { SnapshotStore } from './snapshot-store.js';

async function main(): Promise<void> {
  const configPath = process.env.REDX_PRESENCE_LIGHTING_CONFIG;
  if (configPath === undefined)
    throw new Error('REDX_PRESENCE_LIGHTING_CONFIG must point to a JSON configuration file');
  const config = await loadConfig(configPath);
  const policy = new RoomLightingPolicy(config.rooms);
  const store = new SnapshotStore(config.snapshotPath);
  const existing = await store.load();
  if (existing !== undefined) policy.restore(existing);
  const sink = new DelegatingLightingCommandSink();
  const runtime = new RoomLightingPolicyRuntime(policy, sink);
  const bridge = new HaWebSocketPolicyBridge({
    url: config.ha.websocketUrl,
    token: config.ha.token,
    routes: config.ha.routes,
    rooms: config.ha.roomBindings,
    runtime,
  });
  sink.delegate = bridge;
  const server = createPresenceLightingServer(runtime, () => policy.snapshot(), store);
  setInterval(() => {
    void runtime
      .process({ type: 'tick', at: Date.now() })
      .then(() => store.save(policy.snapshot()))
      .catch((error: unknown) => {
        console.error(error);
      });
  }, 5_000);
  server.listen(config.listenPort, () => {
    console.info(`ReDx presence lighting listening on ${config.listenPort.toString()}`);
  });
  bridge.start();
}

class DelegatingLightingCommandSink implements LightingCommandSink {
  delegate: LightingCommandSink | undefined;

  execute(command: LightingCommand): Promise<CommandDelivery> {
    if (this.delegate === undefined)
      return Promise.resolve({
        outcome: 'failed',
        commandId: command.commandId,
        error: 'HA WebSocket bridge is not ready',
      });
    return this.delegate.execute(command);
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
