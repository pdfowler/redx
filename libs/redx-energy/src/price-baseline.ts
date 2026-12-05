/** A price in effect from `at` until the next change; null marks an invalid interval. */
export interface PriceChange {
  at: number;
  price: number | null;
}

/** Price modes affect only the optional observed-price rank, not the baseline. */
export type PriceMode = 'recurring' | 'frequent';

export interface PriceAnalysisOptions {
  changes: readonly PriceChange[];
  now: number;
  windowMs: number;
  currentPrice: number | null;
  /** The nearest-rank, duration-weighted quantile in (0, 1]. Defaults to 0.2. */
  quantile?: number;
  /** Minimum valid time fraction in (0, 1]. Defaults to 0.95. */
  minCoverage?: number;
  /** Defaults to recurring price levels. */
  mode?: PriceMode;
}

export interface BaselineResult {
  baseline: number | null;
  aboveBaselinePercent: number | null;
  /** Fraction of the window represented by finite-valued observations. */
  coverage: number;
  /** Sorted, distinct exact values observed, including the current price in tiered mode. */
  observedPrices: number[];
  /** Zero-based observed price rank, not an official tariff label. */
  tier: number | null;
  maxTier: number | null;
}

/** Analyze price history using a duration-weighted nearest-rank quantile. */
export function analyzePrice(options: PriceAnalysisOptions): BaselineResult {
  const mode: unknown = options.mode ?? 'recurring';
  if (mode !== 'recurring' && mode !== 'frequent') throw new Error('Invalid price mode');
  return evaluatePrice(
    options.changes,
    options.now,
    options.windowMs,
    options.currentPrice,
    options.quantile,
    options.minCoverage,
    mode === 'recurring',
  );
}

/**
 * Calculate over [now - windowMs, now]. A finite observation remains in effect
 * until the next change; callers must represent known unavailable periods as null.
 * An observation at or before the left edge establishes the price at that edge.
 */
export function evaluatePrice(
  changes: readonly PriceChange[],
  now: number,
  windowMs: number,
  currentPrice: number | null,
  quantile = 0.2,
  minCoverage = 0.95,
  tiered = true,
): BaselineResult {
  if (
    !Number.isFinite(now) ||
    !Number.isFinite(windowMs) ||
    !(windowMs > 0) ||
    !(quantile > 0 && quantile <= 1) ||
    !(minCoverage > 0 && minCoverage <= 1)
  ) {
    throw new Error('Invalid baseline configuration');
  }
  const start = now - windowMs;
  const ordered = [...changes]
    .filter((change) => Number.isFinite(change.at) && change.at <= now)
    .sort((a, b) => a.at - b.at);
  const weights = new Map<number, number>();
  for (let i = 0; i < ordered.length; i++) {
    const item = ordered[i];
    const until = Math.min(now, ordered[i + 1]?.at ?? now);
    const duration = Math.max(0, until - Math.max(start, item.at));
    if (duration > 0 && item.price !== null && Number.isFinite(item.price)) {
      weights.set(item.price, (weights.get(item.price) ?? 0) + duration);
    }
  }
  const sorted = [...weights.entries()].sort(([a], [b]) => a - b);
  const total = sorted.reduce((sum, [, duration]) => sum + duration, 0);
  const coverage = Math.min(1, total / windowMs);
  const observedPrices = sorted.map(([price]) => price);
  let baseline: number | null = null;
  if (coverage >= minCoverage && total > 0) {
    let accumulated = 0;
    for (const [price, duration] of sorted) {
      accumulated += duration;
      if (accumulated >= total * quantile) {
        baseline = price;
        break;
      }
    }
  }
  const validCurrent = currentPrice !== null && Number.isFinite(currentPrice);
  const aboveBaselinePercent =
    baseline !== null && baseline > 0 && validCurrent
      ? (100 * (currentPrice - baseline)) / baseline
      : null;
  // Include a newly entered price immediately, even before it has accumulated duration.
  const prices =
    tiered && validCurrent
      ? [...new Set([...observedPrices, currentPrice])].sort((a, b) => a - b)
      : observedPrices;
  return {
    baseline,
    aboveBaselinePercent,
    coverage,
    observedPrices: prices,
    tier: tiered && baseline !== null && validCurrent ? prices.indexOf(currentPrice) : null,
    maxTier: tiered && baseline !== null && validCurrent ? prices.length - 1 : null,
  };
}
