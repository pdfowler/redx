/** A generic threshold classification; callers decide whether and how to act. */
export type PriceRegime = 'above' | 'baseline';

/** Returns null for unavailable data. Threshold is in percent above baseline. */
export function classifyPrice(
  percent: number | null,
  thresholdPercent: number,
): PriceRegime | null {
  if (!Number.isFinite(thresholdPercent)) throw new Error('Invalid price threshold');
  if (percent === null || !Number.isFinite(percent)) return null;
  return percent > thresholdPercent ? 'above' : 'baseline';
}
