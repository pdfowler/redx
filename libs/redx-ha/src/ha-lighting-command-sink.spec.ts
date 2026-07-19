import { describe, expect, it, vi } from 'vitest';

import { HaLightingCommandSink } from './ha-lighting-command-sink.js';

describe('HaLightingCommandSink', () => {
  it('maps an opaque output to the configured HA service route', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(new Response('{}', { status: 200 }));
    const sink = new HaLightingCommandSink({
      baseUrl: 'http://homeassistant.local:8123/',
      token: 'test-token',
      fetchFn,
      routes: {
        'kitchen-main': {
          normal: {
            domain: 'scene',
            service: 'turn_on',
            target: { entity_id: 'scene.kitchen_normal' },
          },
          grace: {
            domain: 'scene',
            service: 'turn_on',
            target: { entity_id: 'scene.kitchen_accent' },
          },
          off: { domain: 'light', service: 'turn_off', target: { area_id: 'kitchen' } },
        },
      },
    });

    const result = await sink.execute({
      commandId: 'kitchen:1',
      roomId: 'kitchen',
      outputId: 'kitchen-main',
      intent: 'normal',
      causedBy: 'presence',
      at: 1_000,
    });

    expect(result).toEqual({ outcome: 'succeeded', commandId: 'kitchen:1' });
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toBe('http://homeassistant.local:8123/api/services/scene/turn_on');
    expect(init).toMatchObject({ method: 'POST', headers: { Authorization: 'Bearer test-token' } });
  });

  it('does not make a request when an output route is absent', async () => {
    const fetchFn = vi.fn<typeof fetch>();
    const sink = new HaLightingCommandSink({
      baseUrl: 'http://ha',
      token: 'token',
      routes: {},
      fetchFn,
    });

    await expect(
      sink.execute({
        commandId: 'office:1',
        roomId: 'office',
        outputId: 'office-main',
        intent: 'normal',
        causedBy: 'presence',
        at: 1,
      }),
    ).resolves.toMatchObject({ outcome: 'failed' });
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
