import { describe, expect, it } from 'vitest';

import { sourceAt } from './source-schedule.js';
describe('price source schedule', () => {
  it('selects the new source at its effective instant independent of entry order', () => {
    const changes = [
      { effectiveAt: '2027-01-03T00:00:00-08:00', entityId: 'sensor.c' },
      { effectiveAt: '2027-01-02T00:00:00-08:00', entityId: 'sensor.b' },
    ];
    expect(sourceAt('sensor.a', changes, Date.parse('2027-01-02T07:59:59Z'))).toBe('sensor.a');
    expect(sourceAt('sensor.a', changes, Date.parse('2027-01-02T08:00:00Z'))).toBe('sensor.b');
    expect(sourceAt('sensor.a', changes, Date.parse('2027-01-03T08:00:00Z'))).toBe('sensor.c');
  });
  it('rejects malformed schedules', () =>
    { expect(() =>
      sourceAt('sensor.a', [{ effectiveAt: 'nope', entityId: 'sensor.b' }], 0),
    ).toThrow(); });
});

it('requires explicit time zones and validates even future changes', () => {
  expect(() =>
    sourceAt('sensor.a', [{ effectiveAt: '2027-01-02T00:00:00', entityId: 'sensor.b' }], 0),
  ).toThrow();
  expect(() => sourceAt('', [], 0)).toThrow();
});
