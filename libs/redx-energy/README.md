# ReDx Energy

A provider-independent, opt-in library for interpreting an electricity-price feed. It depends on no Home Assistant adapter or ReDx runtime and never controls devices. An application can use the exported analysis with any time-stamped price source, then configure its own actions. The included service is one such adapter.

Install the standalone GitHub release artifact with `npm install https://github.com/pdfowler/redx/releases/download/v0.0.1/redxdev-energy-0.0.1.tgz`. It can also be built from this workspace. It is not published to npm.

```ts
import { analyzePrice, classifyPrice } from '@redxdev/energy';

const result = analyzePrice({
  changes: [
    { at: Date.parse('2026-01-01T00:00:00Z'), price: 0.2 },
    { at: Date.parse('2026-01-01T20:00:00Z'), price: 0.3 },
  ],
  now: Date.parse('2026-01-02T00:00:00Z'),
  windowMs: 24 * 60 * 60 * 1000,
  currentPrice: 0.3,
});
// baseline 0.20; aboveBaselinePercent 50; tier 1; maxTier 1
const regime = classifyPrice(result.aboveBaselinePercent, 0); // 'above'
```

A change is a price in effect until the next change. Supply an observation at or before the window's start to cover its first interval. Use `price: null` for known unavailable intervals. The default baseline is the time-weighted 20th percentile, computed over valid intervals, when coverage is at least 95%. The window, percentile, and minimum coverage are configurable. Coverage measures time _represented by the input_, not proof that a source or recorder was healthy: callers must mark missing intervals and handle freshness before invoking the library. For zero or negative baselines, percentage is unavailable (`null`); missing current data or inadequate coverage also prevents classification. No utility schedules are built in.

The default `mode: 'recurring'` adds an observed, zero-based tier rank among distinct exact prices. `mode: 'frequent'` omits tier ranks for feeds that change often; both use identical baseline and percentage calculations. Ranking reports what was observed in the window, not a utility-defined tariff period or a guarantee that every price level was observed. Values are compared exactly; normalize noisy price sources before analysis if necessary.

`classifyPrice` returns `above` only when the percentage is strictly greater than the configured percentage threshold, `baseline` at or below it, and `null` if no valid percentage is available. This library chooses no default behavior for unknown data. `sourceAt` selects a source from timestamped changes without mixing source histories; each timestamp needs an explicit UTC offset. The caller obtains the chosen source's own history.

From the ReDx workspace, build with `pnpm exec nx build redx-energy`, test with `pnpm exec nx test redx-energy`, and lint with `pnpm exec nx lint redx-energy`. To package the compiled library as a standalone tarball: `npm pack ./dist/libs/redx-energy`. It requires Node.js 22 or newer. This is an early opt-in API; application behavior, tariff accuracy, and source freshness remain the consuming application's responsibility.
