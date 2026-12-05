import { describe, expect, it } from 'vitest';

import { evaluatePrice } from './price-baseline.js';
const h = 3_600_000;
describe('time-weighted price baseline', () => {
  it('weights duration instead of number of changes and ignores a short cheap blip', () => {
    const result = evaluatePrice(
      [
        { at: 0, price: 0.1 },
        { at: h, price: 0.2 },
        { at: 15 * h, price: 0.3 },
        { at: 20 * h, price: 0.25 },
        { at: 24 * h, price: 0.2 },
      ],
      24 * h,
      24 * h,
      0.2,
    );
    expect(result.baseline).toBe(0.2);
    expect(result.aboveBaselinePercent).toBe(0);
    expect(result.coverage).toBe(1);
  });
  it('uses the price in effect at the window boundary and counts invalid gaps', () => {
    const result = evaluatePrice(
      [
        { at: -10 * h, price: 0.2 },
        { at: 5 * h, price: null },
        { at: 6 * h, price: 0.3 },
      ],
      24 * h,
      24 * h,
      0.3,
      0.2,
      0.9,
      true,
    );
    expect(result.coverage).toBeCloseTo(23 / 24);
    expect(result.baseline).toBe(0.2);
    expect(result.aboveBaselinePercent).toBeCloseTo(50);
    expect(result.tier).toBe(1);
    expect(result.maxTier).toBe(1);
  });
  it('withholds baseline for insufficient coverage and percentage for zero or negative baseline', () => {
    expect(evaluatePrice([{ at: 23 * h, price: 0.2 }], 24 * h, 24 * h, 0.2).baseline).toBeNull();
    expect(
      evaluatePrice([{ at: 0, price: 0 }], 24 * h, 24 * h, 0.2).aboveBaselinePercent,
    ).toBeNull();
    expect(
      evaluatePrice([{ at: 0, price: -0.1 }], 24 * h, 24 * h, 0.2).aboveBaselinePercent,
    ).toBeNull();
  });
  it('expires old prices and includes a new current tier immediately', () => {
    const result = evaluatePrice(
      [
        { at: -h, price: 0.1 },
        { at: 0, price: 0.2 },
        { at: 24 * h, price: 0.4 },
      ],
      24 * h,
      24 * h,
      0.4,
      0.2,
      0.95,
      true,
    );
    expect(result.observedPrices).toEqual([0.2, 0.4]);
    expect(result.tier).toBe(1);
  });
});

import { analyzePrice } from './index.js';

describe('public price analysis', () => {
  const options = {
    changes: [
      { at: 0, price: 0.2 },
      { at: 20 * h, price: 0.3 },
    ],
    now: 24 * h,
    windowMs: 24 * h,
    currentPrice: 0.3,
  };
  it('defaults to recurring levels without changing the percentage', () => {
    const recurring = analyzePrice(options);
    const frequent = analyzePrice({ ...options, mode: 'frequent' });
    expect(recurring.tier).toBe(1);
    expect(recurring.maxTier).toBe(1);
    expect(frequent.tier).toBeNull();
    expect(frequent.maxTier).toBeNull();
    expect(frequent.baseline).toBe(recurring.baseline);
    expect(frequent.aboveBaselinePercent).toBe(recurring.aboveBaselinePercent);
  });
  it('handles unknown current data and a single-price window', () => {
    const one = analyzePrice({ ...options, changes: [{ at: 0, price: 0.2 }], currentPrice: 0.2 });
    expect(one.tier).toBe(0);
    expect(one.maxTier).toBe(0);
    const missing = analyzePrice({ ...options, currentPrice: null });
    expect(missing.aboveBaselinePercent).toBeNull();
    expect(missing.tier).toBeNull();
  });
  it('counts known invalid intervals and withholds low-coverage windows', () => {
    const missing = analyzePrice({
      ...options,
      changes: [
        { at: 0, price: 0.2 },
        { at: h, price: null },
        { at: 4 * h, price: 0.3 },
      ],
    });
    expect(missing.coverage).toBeCloseTo(21 / 24);
    expect(missing.baseline).toBeNull();
    expect(missing.tier).toBeNull();
  });
  it('ignores future entries and sorts observations by time', () => {
    const result = analyzePrice({
      ...options,
      changes: [
        { at: 25 * h, price: 0.01 },
        { at: 20 * h, price: 0.3 },
        { at: -h, price: 0.2 },
      ],
    });
    expect(result.baseline).toBe(0.2);
    expect(result.observedPrices).toEqual([0.2, 0.3]);
    expect(result.coverage).toBe(1);
  });
  it('rejects nonfinite window configuration', () => {
    expect(() => analyzePrice({ ...options, windowMs: Infinity })).toThrow();
    expect(() => analyzePrice({ ...options, now: NaN })).toThrow();
    expect(() => analyzePrice({ ...options, quantile: 0 })).toThrow();
    expect(() => analyzePrice({ ...options, minCoverage: 1.1 })).toThrow();
  });
});
