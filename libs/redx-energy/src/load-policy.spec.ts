import { describe, expect, it } from 'vitest';

import { classifyPrice } from './index.js';

describe('price classification', () => {
  it('only labels an amount above the threshold as above', () => {
    expect(classifyPrice(0, 0)).toBe('baseline');
    expect(classifyPrice(0.001, 0)).toBe('above');
    expect(classifyPrice(50, 50)).toBe('baseline');
    expect(classifyPrice(50.1, 50)).toBe('above');
    expect(classifyPrice(-2, 0)).toBe('baseline');
  });

  it('does not classify unavailable values or invalid thresholds', () => {
    expect(classifyPrice(null, 0)).toBeNull();
    expect(classifyPrice(NaN, 0)).toBeNull();
    expect(classifyPrice(Infinity, 0)).toBeNull();
    expect(() => classifyPrice(0, NaN)).toThrow();
  });
});
