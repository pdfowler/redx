import { describe, expect, it } from 'vitest';

import { parseConfig } from './config.js';
import { EnergyService } from './service.js';
const now = Date.parse('2026-12-01T12:00:00Z');
const h = 3600000;
const baseConfig = { haUrl: 'http://ha.local:8123', sourceEntityId: 'sensor.rate' };
function mockHa() {
  let current = '0.30';
  let updated = new Date(now).toISOString();
  let history: unknown[] = [
    { state: '0.20', last_changed: new Date(now - 25 * h).toISOString() },
    { state: '0.30', last_changed: new Date(now - h).toISOString() },
  ];
  const calls: { path: string; body: Record<string, unknown> }[] = [];
  const entityStates: Record<string, string> = {
    'climate.office': 'heat',
    'humidifier.stairs': 'on',
  };
  let failService = false;
  const fakeFetch: typeof fetch = async (input, init) => {
    await Promise.resolve();
    const url = new URL(
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
    );
    const path = decodeURIComponent(url.pathname);
    const body =
      typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {};
    if (path === '/api/states/sensor.rate')
      return Response.json({
        state: current,
        last_updated: updated,
        attributes: { unit_of_measurement: 'USD/kWh' },
      });
    if (path.startsWith('/api/history/period/')) return Response.json([history]);
    if (path.startsWith('/api/states/'))
      return Response.json({ state: entityStates[path.slice('/api/states/'.length)] ?? 'off' });
    if (path.startsWith('/api/services/')) {
      calls.push({ path, body });
      if (path !== '/api/services/mqtt/publish') {
        if (failService) return new Response('{}', { status: 500 });
        entityStates[String(body.entity_id)] = path.endsWith('/turn_off') ? 'off' : 'on';
      }
      return Response.json([]);
    }
    return new Response('{}', { status: 404 });
  };
  const mqtt = () => calls.filter((c) => c.path === '/api/services/mqtt/publish');
  const actions = () => calls.filter((c) => c.path !== '/api/services/mqtt/publish');
  const state = () =>
    JSON.parse(
      String(
        mqtt()
          .reverse()
          .find((c) => String(c.body.topic).endsWith('/state'))?.body.payload,
      ),
    ) as Record<string, unknown>;
  return {
    fakeFetch,
    calls,
    mqtt,
    actions,
    state,
    entityStates,
    setCurrent: (value: string) => {
      current = value;
    },
    setUpdated: (value: string) => {
      updated = value;
    },
    setHistory: (value: unknown[]) => {
      history = value;
    },
    setFail: (value: boolean) => {
      failService = value;
    },
  };
}
describe('HA price service configuration', () => {
  it('defaults to recurring levels, 24 hours, and no load actions', () => {
    const config = parseConfig(baseConfig);
    expect(config.mode).toBe('recurring');
    expect(config.windowHours).toBe(24);
    expect(config.actions).toEqual({ above: [], baseline: [] });
  });
  it('rejects ambiguous legacy actions, unsafe names, invalid windows and malformed schedules', () => {
    for (const patch of [
      { officeEntityId: 'climate.office' },
      { tiered: true },
      { instanceId: 'bad/name' },
      { windowHours: -1 },
      { quantile: 0 },
      { sourceChanges: [{ effectiveAt: '2026-01-01', entityId: 'sensor.rate' }] },
      {
        actions: {
          above: [
            {
              domain: 'climate',
              service: 'turn_off',
              entityId: 'climate.office',
              data: { entity_id: 'switch.other' },
            },
          ],
        },
      },
    ])
      expect(() => parseConfig({ ...baseConfig, ...patch })).toThrow();
  });
});
describe('HA service simulated integration', () => {
  it('publishes recurring tiers by default with isolated MQTT discovery and does not control loads', async () => {
    const ha = mockHa();
    const service = new EnergyService(
      parseConfig({ ...baseConfig, instanceId: 'test_power', name: 'Power Test', windowHours: 24 }),
      'secret',
      ha.fakeFetch,
      () => now,
    );
    await service.cycle();
    const configs = ha.mqtt().filter((c) => String(c.body.topic).endsWith('/config'));
    expect(configs).toHaveLength(4);
    expect(configs.map((c) => c.body.topic)).toContain(
      'homeassistant/sensor/test_power_tier/config',
    );
    expect(ha.state()).toMatchObject({
      regime: 'above',
      baseline: 0.2,
      tier: 1,
      highest_observed_tier: 1,
    });
    expect(ha.actions()).toHaveLength(0);
  });
  it('removes retained tier discovery in frequent mode', async () => {
    const ha = mockHa();
    await new EnergyService(
      parseConfig({ ...baseConfig, mode: 'frequent' }),
      'secret',
      ha.fakeFetch,
      () => now,
    ).cycle();
    const removed = ha
      .mqtt()
      .find((call) => call.body.topic === 'homeassistant/sensor/redx_energy_price_tier/config');
    expect(removed?.body).toEqual({
      topic: 'homeassistant/sensor/redx_energy_price_tier/config',
      payload: '',
      retain: true,
    });
    expect(ha.state()).toMatchObject({ regime: 'above', tier: 'unavailable' });
  });
  it('executes only explicitly configured actions on transitions and preserves manual overrides until the next transition', async () => {
    const ha = mockHa();
    const actions = {
      above: [
        { domain: 'climate', service: 'turn_off', entityId: 'climate.office' },
        { domain: 'humidifier', service: 'turn_off', entityId: 'humidifier.stairs' },
      ],
      baseline: [{ domain: 'humidifier', service: 'turn_on', entityId: 'humidifier.stairs' }],
    };
    const service = new EnergyService(
      parseConfig({ ...baseConfig, actions }),
      'secret',
      ha.fakeFetch,
      () => now,
    );
    await service.cycle();
    expect(ha.actions().map((c) => c.path)).toEqual([
      '/api/services/climate/turn_off',
      '/api/services/humidifier/turn_off',
    ]);
    ha.entityStates['climate.office'] = 'heat';
    await service.cycle();
    expect(ha.actions()).toHaveLength(2);
    ha.setCurrent('0.20');
    await service.cycle();
    expect(ha.actions().map((c) => c.path)).toEqual([
      '/api/services/climate/turn_off',
      '/api/services/humidifier/turn_off',
      '/api/services/humidifier/turn_on',
    ]);
    expect(ha.entityStates['climate.office']).toBe('heat');
  });
  it('does not act on unknown, stale, missing, or zero-baseline data and retries failed actions', async () => {
    const ha = mockHa();
    const service = new EnergyService(
      parseConfig({
        ...baseConfig,
        maxSourceAgeSeconds: 10800,
        actions: {
          above: [{ domain: 'climate', service: 'turn_off', entityId: 'climate.office' }],
        },
      }),
      'secret',
      ha.fakeFetch,
      () => now,
    );
    ha.setCurrent('unavailable');
    await service.cycle();
    expect(ha.actions()).toHaveLength(0);
    ha.setCurrent('0.30');
    ha.setUpdated(new Date(now - 4 * h).toISOString());
    await service.cycle();
    expect(ha.actions()).toHaveLength(0);
    ha.setUpdated(new Date(now).toISOString());
    ha.setHistory([{ state: '0.3', last_changed: new Date(now - h).toISOString() }]);
    await service.cycle();
    expect(ha.actions()).toHaveLength(0);
    ha.setHistory([{ state: '0', last_changed: new Date(now - 25 * h).toISOString() }]);
    await service.cycle();
    expect(ha.actions()).toHaveLength(0);
    ha.setHistory([{ state: '0.2', last_changed: new Date(now - 25 * h).toISOString() }]);
    ha.setFail(true);
    await service.cycle();
    expect(ha.actions()).toHaveLength(1);
    ha.setFail(false);
    await service.cycle();
    expect(ha.actions()).toHaveLength(2);
  });
});
