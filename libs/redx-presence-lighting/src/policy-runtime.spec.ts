import { describe, expect, it } from 'vitest';

import type { LightingCommand, LightingCommandSink } from './contracts.js';
import { RoomLightingPolicyRuntime } from './policy-runtime.js';
import { RoomLightingPolicy } from './room-lighting-policy.js';

class RecordingSink implements LightingCommandSink {
  readonly commands: LightingCommand[] = [];

  execute(command: LightingCommand): Promise<{ outcome: 'succeeded'; commandId: string }> {
    this.commands.push(command);
    return Promise.resolve({ outcome: 'succeeded', commandId: command.commandId });
  }
}

describe('RoomLightingPolicyRuntime', () => {
  it('sends only transition commands to its adapter', async () => {
    const sink = new RecordingSink();
    const runtime = new RoomLightingPolicyRuntime(
      new RoomLightingPolicy([
        {
          roomId: 'office',
          outputId: 'office-main',
          gracePeriodMs: 0,
          intents: ['normal', 'grace', 'off'],
        },
      ]),
      sink,
    );

    await runtime.process({ type: 'presence', roomId: 'office', occupied: true, at: 1_000 });
    await runtime.process({ type: 'presence', roomId: 'office', occupied: true, at: 2_000 });
    await runtime.process({ type: 'presence', roomId: 'office', occupied: false, at: 3_000 });

    expect(sink.commands.map((command) => command.intent)).toEqual(['normal', 'off']);
  });

  it('records adapter failure without rolling policy state back', async () => {
    const runtime = new RoomLightingPolicyRuntime(
      new RoomLightingPolicy([
        {
          roomId: 'office',
          outputId: 'office-main',
          gracePeriodMs: 0,
          intents: ['normal', 'grace', 'off'],
        },
      ]),
      { execute: () => Promise.reject(new Error('Home Assistant unavailable')) },
    );

    const outcome = await runtime.process({
      type: 'presence',
      roomId: 'office',
      occupied: true,
      at: 1_000,
    });

    expect(outcome.results[0]?.trace.nextPhase).toBe('occupied');
    expect(outcome.deliveries).toMatchObject([
      { delivery: { outcome: 'failed', error: 'Home Assistant unavailable' } },
    ]);
  });
});
