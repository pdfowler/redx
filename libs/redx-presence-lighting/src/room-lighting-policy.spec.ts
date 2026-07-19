import { describe, expect, it } from 'vitest';

import { RoomLightingPolicy } from './room-lighting-policy.js';

const policy = (): RoomLightingPolicy =>
  new RoomLightingPolicy([
    {
      roomId: 'kitchen',
      outputId: 'kitchen-main',
      gracePeriodMs: 60_000,
      restorationWindowMs: 30 * 60_000,
      intents: ['normal', 'restore', 'grace', 'off'],
    },
  ]);

describe('RoomLightingPolicy', () => {
  it('replays an occupied, grace, and off sequence deterministically', () => {
    const first = policy();
    const second = policy();
    const events = [
      { type: 'presence' as const, roomId: 'kitchen', occupied: true, at: 1_000 },
      { type: 'presence' as const, roomId: 'kitchen', occupied: false, at: 2_000 },
      { type: 'tick' as const, at: 62_000 },
    ];

    function replay(
      instance: RoomLightingPolicy,
    ): Array<ReturnType<RoomLightingPolicy['process']>[number]['command']> {
      return events.flatMap((event) => instance.process(event).map((result) => result.command));
    }

    expect(replay(first)).toEqual(replay(second));
    expect(
      replay(policy())
        .filter((command): command is NonNullable<typeof command> => command !== undefined)
        .map((command) => command.intent),
    ).toEqual(['normal', 'grace', 'off']);
  });

  it('does not duplicate commands for duplicate events or stale events', () => {
    const instance = policy();
    expect(
      instance.process({ type: 'presence', roomId: 'kitchen', occupied: true, at: 1_000 })[0]
        ?.command?.intent,
    ).toBe('normal');
    expect(
      instance.process({ type: 'presence', roomId: 'kitchen', occupied: true, at: 1_000 })[0]
        ?.command,
    ).toBeUndefined();
    expect(
      instance.process({ type: 'presence', roomId: 'kitchen', occupied: false, at: 999 })[0]?.trace
        .reason,
    ).toBe('rejected_stale_event');
    expect(instance.getState('kitchen')).toEqual({
      phase: 'occupied',
      lastEventAt: 1_000,
      commandSequence: 1,
    });
  });

  it('preserves a manual override until authoritative vacancy', () => {
    const instance = policy();
    instance.process({ type: 'presence', roomId: 'kitchen', occupied: true, at: 1_000 });
    expect(
      instance.process({ type: 'manual_override', roomId: 'kitchen', at: 2_000 })[0]?.trace
        .nextPhase,
    ).toBe('manual_hold');
    expect(
      instance.process({ type: 'presence', roomId: 'kitchen', occupied: true, at: 3_000 })[0]
        ?.command,
    ).toBeUndefined();
    expect(
      instance.process({ type: 'presence', roomId: 'kitchen', occupied: false, at: 4_000 })[0]
        ?.command,
    ).toBeUndefined();
    expect(instance.getState('kitchen').phase).toBe('vacant');
  });

  it('does not turn lights off after presence returns during grace', () => {
    const instance = policy();
    instance.process({ type: 'presence', roomId: 'kitchen', occupied: true, at: 1_000 });
    instance.process({ type: 'presence', roomId: 'kitchen', occupied: false, at: 2_000 });
    expect(
      instance.process({ type: 'presence', roomId: 'kitchen', occupied: true, at: 3_000 })[0]
        ?.command?.intent,
    ).toBe('restore');
    expect(instance.process({ type: 'tick', at: 62_000 })[0]?.command).toBeUndefined();
  });

  it('restores only within the configured restoration window', () => {
    const instance = policy();
    instance.process({ type: 'presence', roomId: 'kitchen', occupied: true, at: 1_000 });
    instance.process({ type: 'presence', roomId: 'kitchen', occupied: false, at: 2_000 });
    instance.process({ type: 'tick', at: 62_000 });
    expect(
      instance.process({ type: 'presence', roomId: 'kitchen', occupied: true, at: 1_800_000 })[0]
        ?.command?.intent,
    ).toBe('restore');
    instance.process({ type: 'presence', roomId: 'kitchen', occupied: false, at: 1_801_000 });
    instance.process({ type: 'tick', at: 1_861_000 });
    expect(
      instance.process({ type: 'presence', roomId: 'kitchen', occupied: true, at: 3_602_000 })[0]
        ?.command?.intent,
    ).toBe('normal');
  });

  it('restores grace and manual hold from a serializable snapshot', () => {
    const original = policy();
    original.process({ type: 'presence', roomId: 'kitchen', occupied: true, at: 1_000 });
    original.process({ type: 'presence', roomId: 'kitchen', occupied: false, at: 2_000 });
    const restored = policy();
    const snapshot = original.snapshot();
    expect(JSON.parse(JSON.stringify(snapshot)) as unknown).toEqual(snapshot);
    restored.restore(snapshot);
    expect(restored.process({ type: 'tick', at: 62_000 })[0]?.command?.intent).toBe('off');

    original.process({ type: 'presence', roomId: 'kitchen', occupied: true, at: 63_000 });
    original.process({ type: 'manual_override', roomId: 'kitchen', at: 64_000 });
    const holdRestored = policy();
    holdRestored.restore(original.snapshot());
    expect(holdRestored.getState('kitchen').phase).toBe('manual_hold');
  });
});
