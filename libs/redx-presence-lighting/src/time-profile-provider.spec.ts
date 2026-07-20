import { describe, expect, it } from 'vitest';

import { TimeProfileProvider } from './time-profile-provider.js';

const profile = {
  modes: {
    normal: [
      { start: '05:00', end: '17:00', noLighting: true },
      { start: '17:00', end: '21:00', brightnessPct: 30, colorTempKelvin: 3000 },
      { start: '21:00', end: '05:00', noLighting: true },
    ],
    hosting: [{ start: '17:00', end: '23:30', brightnessPct: 55, colorTempKelvin: 2700 }],
  },
  fallback: { noLighting: true },
} as const;

const at = (hour: number, minute = 0): Date => new Date(Date.UTC(2026, 6, 20, hour + 7, minute));

describe('TimeProfileProvider', () => {
  it('resolves the normal evening baseline in local time', () => {
    const result = new TimeProfileProvider(profile).resolve({
      at: at(18, 30),
      timeZone: 'America/Los_Angeles',
    });

    expect(result).toMatchObject({
      kind: 'baseline',
      attributes: { brightness_pct: 30, color_temp_kelvin: 3000 },
      explanation: { selectedMode: 'normal', source: 'range', localTime: '18:30' },
    });
  });

  it('selects an explicit hosting mode without changing the time profile', () => {
    const result = new TimeProfileProvider(profile).resolve({
      at: at(18, 30),
      timeZone: 'America/Los_Angeles',
      mode: 'hosting',
    });

    expect(result).toMatchObject({
      kind: 'baseline',
      attributes: { brightness_pct: 55, color_temp_kelvin: 2700 },
      explanation: { selectedMode: 'hosting', source: 'range' },
    });
  });

  it('selects a cross-midnight no-lighting range', () => {
    const result = new TimeProfileProvider(profile).resolve({
      at: at(1, 30),
      timeZone: 'America/Los_Angeles',
    });

    expect(result).toMatchObject({
      kind: 'no_lighting',
      explanation: { selectedMode: 'normal', source: 'range', localTime: '01:30' },
    });
  });

  it('omits unsupported color temperature while retaining brightness', () => {
    const result = new TimeProfileProvider(profile).resolve({
      at: at(18, 30),
      timeZone: 'America/Los_Angeles',
      capabilities: { supportsBrightness: true, supportsColorTempKelvin: false },
    });

    expect(result).toMatchObject({
      kind: 'baseline',
      attributes: { brightness_pct: 30 },
      explanation: { omittedAttributes: ['color_temp_kelvin'] },
    });
  });

  it('uses the deterministic fallback for an unknown explicit mode', () => {
    const result = new TimeProfileProvider(profile).resolve({
      at: at(18, 30),
      timeZone: 'America/Los_Angeles',
      mode: 'unexpected',
    });

    expect(result).toMatchObject({
      kind: 'no_lighting',
      explanation: { selectedMode: 'unexpected', source: 'fallback' },
    });
  });

  it('rejects overlapping local-time ranges before use', () => {
    expect(
      () =>
        new TimeProfileProvider({
          modes: {
            normal: [
              { start: '17:00', end: '21:00', brightnessPct: 30 },
              { start: '20:00', end: '22:00', brightnessPct: 40 },
            ],
          },
          fallback: { noLighting: true },
        }),
    ).toThrow('overlapping ranges');
  });
});
