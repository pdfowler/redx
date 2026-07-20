import type {
  CommandDelivery,
  LightingCommand,
  LightingCommandSink,
} from '@redxdev/presence-lighting';
import { RoomLightingPolicy, RoomLightingPolicyRuntime } from '@redxdev/presence-lighting';
import { describe, expect, it, vi } from 'vitest';

import { HaWebSocketPolicyBridge } from './ha-websocket-policy-bridge.js';

class FakeSocket {
  readonly sent: Record<string, unknown>[] = [];
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;

  send(data: string): void {
    this.sent.push(JSON.parse(data) as Record<string, unknown>);
  }
  close(): void {
    this.onclose?.();
  }
  emit(message: Record<string, unknown>): void {
    this.onmessage?.({ data: JSON.stringify(message) });
  }
}

class DeferredSink implements LightingCommandSink {
  delegate: LightingCommandSink | undefined;

  execute(command: LightingCommand): Promise<CommandDelivery> {
    if (this.delegate === undefined) throw new Error('Bridge is not ready');
    return this.delegate.execute(command);
  }
}

describe('HaWebSocketPolicyBridge', () => {
  it('authenticates, reconciles occupancy, calls HA, and separates its own light event from a manual override', async () => {
    const socket = new FakeSocket();
    const policy = new RoomLightingPolicy([
      {
        roomId: 'bathroom',
        outputId: 'bathroom-main',
        gracePeriodMs: 60_000,
        intents: ['normal', 'grace', 'off'],
      },
    ]);
    const sink = new DeferredSink();
    const runtime = new RoomLightingPolicyRuntime(policy, sink);
    const bridge = new HaWebSocketPolicyBridge({
      url: 'ws://ha/api/websocket',
      token: 'token',
      runtime,
      now: () => 1_000,
      webSocketFactory: () => socket,
      rooms: [
        {
          roomId: 'bathroom',
          occupancyEntityId: 'binary_sensor.bathroom_occupied',
          controlledEntityIds: ['light.bathroom'],
        },
      ],
      routes: {
        'bathroom-main': {
          normal: { domain: 'light', service: 'turn_on', target: { entity_id: 'light.bathroom' } },
          grace: { domain: 'light', service: 'turn_on', target: { entity_id: 'light.bathroom' } },
          off: { domain: 'light', service: 'turn_off', target: { entity_id: 'light.bathroom' } },
        },
      },
    });
    sink.delegate = bridge;

    bridge.start();
    socket.emit({ type: 'auth_required' });
    expect(socket.sent).toContainEqual({ type: 'auth', access_token: 'token' });

    socket.emit({ type: 'auth_ok' });
    await vi.waitFor(() => {
      expect(socket.sent).toContainEqual({ id: 1, type: 'get_states' });
    });
    socket.emit({
      id: 1,
      type: 'result',
      success: true,
      result: [{ entity_id: 'binary_sensor.bathroom_occupied', state: 'on' }],
    });
    await vi.waitFor(() => {
      expect(socket.sent).toContainEqual({
        id: 2,
        type: 'call_service',
        domain: 'light',
        service: 'turn_on',
        service_data: undefined,
        target: { entity_id: 'light.bathroom' },
      });
    });
    socket.emit({ id: 2, type: 'result', success: true, result: {} });
    await vi.waitFor(() => {
      expect(socket.sent).toContainEqual({
        id: 3,
        type: 'subscribe_trigger',
        trigger: {
          platform: 'state',
          entity_id: ['binary_sensor.bathroom_occupied', 'light.bathroom'],
        },
      });
    });
    socket.emit({ id: 3, type: 'result', success: true, result: null });

    socket.emit({
      type: 'event',
      event: { variables: { trigger: { entity_id: 'light.bathroom', to_state: { state: 'on' } } } },
    });
    await vi.waitFor(() => {
      expect(policy.getState('bathroom').phase).toBe('occupied');
    });
    socket.emit({
      type: 'event',
      event: {
        variables: { trigger: { entity_id: 'light.bathroom', to_state: { state: 'off' } } },
      },
    });
    await vi.waitFor(() => {
      expect(policy.getState('bathroom').phase).toBe('manual_hold');
    });
  });

  it('restores each controlled light state after a timely return from grace', async () => {
    const socket = new FakeSocket();
    const policy = new RoomLightingPolicy([
      {
        roomId: 'kitchen',
        outputId: 'kitchen-main',
        gracePeriodMs: 60_000,
        restorationWindowMs: 30 * 60_000,
        intents: ['normal', 'restore', 'grace', 'off'],
      },
    ]);
    const sink = new DeferredSink();
    const runtime = new RoomLightingPolicyRuntime(policy, sink);
    const bridge = new HaWebSocketPolicyBridge({
      url: 'ws://ha/api/websocket',
      token: 'token',
      runtime,
      now: () => 1_000,
      webSocketFactory: () => socket,
      rooms: [
        {
          roomId: 'kitchen',
          occupancyEntityId: 'binary_sensor.kitchen_occupied',
          controlledEntityIds: ['light.kitchen_main'],
          timeProfile: {
            timeZone: 'America/Los_Angeles',
            modes: {
              normal: [{ start: '00:00', end: '23:59', brightnessPct: 30 }],
            },
            fallback: { brightnessPct: 30 },
          },
        },
      ],
      routes: {
        'kitchen-main': {
          normal: {
            domain: 'light',
            service: 'turn_on',
            target: { entity_id: 'light.kitchen_main' },
          },
          grace: {
            domain: 'light',
            service: 'turn_on',
            target: { entity_id: 'light.kitchen_main' },
            data: { brightness_pct: 20 },
          },
          off: {
            domain: 'light',
            service: 'turn_off',
            target: { entity_id: 'light.kitchen_main' },
          },
        },
      },
    });
    sink.delegate = bridge;
    bridge.start();
    socket.emit({ type: 'auth_required' });
    socket.emit({ type: 'auth_ok' });
    await vi.waitFor(() => {
      expect(socket.sent).toContainEqual({ id: 1, type: 'get_states' });
    });
    socket.emit({
      id: 1,
      type: 'result',
      success: true,
      result: [
        { entity_id: 'binary_sensor.kitchen_occupied', state: 'off' },
        {
          entity_id: 'light.kitchen_main',
          state: 'on',
          attributes: { brightness: 128, color_temp_kelvin: 2700 },
        },
      ],
    });
    await vi.waitFor(() => {
      expect(socket.sent).toContainEqual({
        id: 2,
        type: 'subscribe_trigger',
        trigger: {
          platform: 'state',
          entity_id: ['binary_sensor.kitchen_occupied', 'light.kitchen_main'],
        },
      });
    });
    socket.emit({ id: 2, type: 'result', success: true, result: null });

    socket.emit({
      type: 'event',
      event: {
        variables: {
          trigger: { entity_id: 'binary_sensor.kitchen_occupied', to_state: { state: 'on' } },
        },
      },
    });
    await vi.waitFor(() => {
      expect(socket.sent).toContainEqual({
        id: 3,
        type: 'call_service',
        domain: 'light',
        service: 'turn_on',
        service_data: { brightness_pct: 30 },
        target: { entity_id: 'light.kitchen_main' },
      });
    });
    socket.emit({ id: 3, type: 'result', success: true, result: {} });

    socket.emit({
      type: 'event',
      event: {
        variables: {
          trigger: { entity_id: 'binary_sensor.kitchen_occupied', to_state: { state: 'off' } },
        },
      },
    });
    await vi.waitFor(() => {
      expect(socket.sent).toContainEqual({
        id: 4,
        type: 'call_service',
        domain: 'light',
        service: 'turn_on',
        service_data: { brightness_pct: 20 },
        target: { entity_id: 'light.kitchen_main' },
      });
    });
    socket.emit({ id: 4, type: 'result', success: true, result: {} });

    socket.emit({
      type: 'event',
      event: {
        variables: {
          trigger: { entity_id: 'binary_sensor.kitchen_occupied', to_state: { state: 'on' } },
        },
      },
    });
    await vi.waitFor(() => {
      expect(socket.sent).toContainEqual({
        id: 5,
        type: 'call_service',
        domain: 'light',
        service: 'turn_on',
        service_data: { brightness: 128, color_temp_kelvin: 2700 },
        target: { entity_id: 'light.kitchen_main' },
      });
    });
  });

  it('waits for an optional HA eligibility entity before applying an arrival scene', async () => {
    const socket = new FakeSocket();
    const policy = new RoomLightingPolicy([
      {
        roomId: 'kitchen',
        outputId: 'kitchen-main',
        gracePeriodMs: 60_000,
        intents: ['normal', 'grace', 'off'],
      },
    ]);
    const sink = new DeferredSink();
    const runtime = new RoomLightingPolicyRuntime(policy, sink);
    const bridge = new HaWebSocketPolicyBridge({
      url: 'ws://ha/api/websocket',
      token: 'token',
      runtime,
      now: () => 1_000,
      webSocketFactory: () => socket,
      rooms: [
        {
          roomId: 'kitchen',
          occupancyEntityId: 'binary_sensor.kitchen_occupied',
          autoOnEligibilityEntityId: 'binary_sensor.kitchen_evening',
          controlledEntityIds: ['light.kitchen_main'],
        },
      ],
      routes: {
        'kitchen-main': {
          normal: {
            domain: 'light',
            service: 'turn_on',
            target: { entity_id: 'light.kitchen_main' },
          },
          grace: {
            domain: 'light',
            service: 'turn_on',
            target: { entity_id: 'light.kitchen_main' },
          },
          off: {
            domain: 'light',
            service: 'turn_off',
            target: { entity_id: 'light.kitchen_main' },
          },
        },
      },
    });
    sink.delegate = bridge;
    bridge.start();
    socket.emit({ type: 'auth_required' });
    socket.emit({ type: 'auth_ok' });
    await vi.waitFor(() => {
      expect(socket.sent).toContainEqual({ id: 1, type: 'get_states' });
    });
    socket.emit({
      id: 1,
      type: 'result',
      success: true,
      result: [
        { entity_id: 'binary_sensor.kitchen_occupied', state: 'on' },
        { entity_id: 'binary_sensor.kitchen_evening', state: 'off' },
      ],
    });
    await vi.waitFor(() => {
      expect(socket.sent).toContainEqual({
        id: 2,
        type: 'subscribe_trigger',
        trigger: {
          platform: 'state',
          entity_id: [
            'binary_sensor.kitchen_occupied',
            'light.kitchen_main',
            'binary_sensor.kitchen_evening',
          ],
        },
      });
    });
    expect(socket.sent).not.toContainEqual({
      id: 3,
      type: 'call_service',
      domain: 'light',
      service: 'turn_on',
      service_data: undefined,
      target: { entity_id: 'light.kitchen_main' },
    });
    socket.emit({ id: 2, type: 'result', success: true, result: null });
    socket.emit({
      type: 'event',
      event: {
        variables: {
          trigger: { entity_id: 'binary_sensor.kitchen_evening', to_state: { state: 'on' } },
        },
      },
    });
    await vi.waitFor(() => {
      expect(socket.sent).toContainEqual({
        id: 3,
        type: 'call_service',
        domain: 'light',
        service: 'turn_on',
        service_data: undefined,
        target: { entity_id: 'light.kitchen_main' },
      });
    });
  });

  it('applies a normal arrival profile per target capability', async () => {
    const socket = new FakeSocket();
    const policy = new RoomLightingPolicy([
      {
        roomId: 'kitchen',
        outputId: 'kitchen-ambient',
        gracePeriodMs: 60_000,
        intents: ['normal', 'grace', 'off'],
      },
    ]);
    const sink = new DeferredSink();
    const runtime = new RoomLightingPolicyRuntime(policy, sink);
    const bridge = new HaWebSocketPolicyBridge({
      url: 'ws://ha/api/websocket',
      token: 'token',
      runtime,
      now: () => Date.UTC(2026, 6, 21, 1, 30),
      webSocketFactory: () => socket,
      rooms: [
        {
          roomId: 'kitchen',
          occupancyEntityId: 'binary_sensor.kitchen_occupied',
          controlledEntityIds: ['light.kitchen_ambient'],
          timeProfile: {
            timeZone: 'America/Los_Angeles',
            modeEntityId: 'input_select.redx_lighting_mode',
            modes: {
              normal: [
                { start: '17:00', end: '21:00', brightnessPct: 30, colorTempKelvin: 2700 },
                { start: '21:00', end: '05:00', noLighting: true },
              ],
              hosting: [{ start: '17:00', end: '23:30', brightnessPct: 55 }],
            },
            fallback: { noLighting: true },
          },
        },
      ],
      routes: {
        'kitchen-ambient': {
          normal: {
            domain: 'light',
            service: 'turn_on',
            target: { entity_id: 'light.kitchen_ambient' },
            data: { transition: 3 },
          },
          grace: {
            domain: 'light',
            service: 'turn_on',
            target: { entity_id: 'light.kitchen_ambient' },
          },
          off: {
            domain: 'light',
            service: 'turn_off',
            target: { entity_id: 'light.kitchen_ambient' },
          },
        },
      },
    });
    sink.delegate = bridge;
    bridge.start();
    socket.emit({ type: 'auth_required' });
    socket.emit({ type: 'auth_ok' });
    await vi.waitFor(() => {
      expect(socket.sent).toContainEqual({ id: 1, type: 'get_states' });
    });
    socket.emit({
      id: 1,
      type: 'result',
      success: true,
      result: [
        { entity_id: 'binary_sensor.kitchen_occupied', state: 'on' },
        { entity_id: 'input_select.redx_lighting_mode', state: 'hosting' },
        {
          entity_id: 'light.kitchen_ambient',
          state: 'off',
          attributes: { supported_color_modes: ['brightness'] },
        },
      ],
    });
    await vi.waitFor(() => {
      expect(socket.sent).toContainEqual({
        id: 2,
        type: 'call_service',
        domain: 'light',
        service: 'turn_on',
        service_data: { transition: 3, brightness_pct: 55 },
        target: { entity_id: 'light.kitchen_ambient' },
      });
    });
  });

  it('does not call Home Assistant during a profile no-lighting interval', async () => {
    const socket = new FakeSocket();
    const policy = new RoomLightingPolicy([
      {
        roomId: 'kitchen',
        outputId: 'kitchen-ambient',
        gracePeriodMs: 60_000,
        intents: ['normal', 'grace', 'off'],
      },
    ]);
    const sink = new DeferredSink();
    const runtime = new RoomLightingPolicyRuntime(policy, sink);
    const bridge = new HaWebSocketPolicyBridge({
      url: 'ws://ha/api/websocket',
      token: 'token',
      runtime,
      now: () => Date.UTC(2026, 6, 21, 9, 30),
      webSocketFactory: () => socket,
      rooms: [
        {
          roomId: 'kitchen',
          occupancyEntityId: 'binary_sensor.kitchen_occupied',
          controlledEntityIds: ['light.kitchen_ambient'],
          timeProfile: {
            timeZone: 'America/Los_Angeles',
            modes: { normal: [{ start: '21:00', end: '05:00', noLighting: true }] },
            fallback: { noLighting: true },
          },
        },
      ],
      routes: {
        'kitchen-ambient': {
          normal: {
            domain: 'light',
            service: 'turn_on',
            target: { entity_id: 'light.kitchen_ambient' },
          },
          grace: {
            domain: 'light',
            service: 'turn_on',
            target: { entity_id: 'light.kitchen_ambient' },
          },
          off: {
            domain: 'light',
            service: 'turn_off',
            target: { entity_id: 'light.kitchen_ambient' },
          },
        },
      },
    });
    sink.delegate = bridge;
    bridge.start();
    socket.emit({ type: 'auth_required' });
    socket.emit({ type: 'auth_ok' });
    await vi.waitFor(() => {
      expect(socket.sent).toContainEqual({ id: 1, type: 'get_states' });
    });
    socket.emit({
      id: 1,
      type: 'result',
      success: true,
      result: [
        { entity_id: 'binary_sensor.kitchen_occupied', state: 'on' },
        {
          entity_id: 'light.kitchen_ambient',
          state: 'off',
          attributes: { supported_color_modes: ['brightness'] },
        },
      ],
    });
    await vi.waitFor(() => {
      expect(socket.sent).toContainEqual({
        id: 2,
        type: 'subscribe_trigger',
        trigger: {
          platform: 'state',
          entity_id: ['binary_sensor.kitchen_occupied', 'light.kitchen_ambient'],
        },
      });
    });
    expect(socket.sent.some((message) => message.type === 'call_service')).toBe(false);
  });
});
