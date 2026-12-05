import { classifyPrice, type PriceRegime } from '../../../libs/redx-energy/src/load-policy.js';
import { evaluatePrice, type PriceChange } from '../../../libs/redx-energy/src/price-baseline.js';
import { sourceAt } from '../../../libs/redx-energy/src/source-schedule.js';
import type { Config } from './config.js';

interface HaState {
  state: string;
  last_changed: string;
  last_updated: string;
  attributes?: Record<string, unknown>;
}
type Fetch = typeof fetch;
function numericState(value: unknown): number | null {
  if (typeof value !== 'string' || !value.trim() || value === 'unknown' || value === 'unavailable')
    return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
function log(level: string, event: string, detail: Record<string, unknown> = {}): void {
  // Structured output without credentials; replace with the project Pino transport when available.
  process.stdout.write(`${JSON.stringify({ level, event, ...detail })}\n`);
}
export class EnergyService {
  private discoveryUnit: string | null | undefined;
  private appliedRegime: PriceRegime | null = null;
  private readonly applied = new Set<number>();
  private readonly topic: string;
  constructor(
    private readonly config: Config,
    private readonly token: string,
    private readonly requestFetch: Fetch = fetch,
    private readonly now = Date.now,
  ) {
    if (!token.trim()) throw new Error('HA token must not be empty');
    this.topic = `redx/${config.instanceId}`;
  }
  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    const result = await this.requestFetch(`${this.config.haUrl}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(15_000),
    });
    if (!result.ok) throw new Error(`HA request failed (${result.status.toString()})`);
    return (await result.json()) as T;
  }
  private async publish(topic: string, payload: unknown, retain = false): Promise<void> {
    await this.request('/api/services/mqtt/publish', {
      method: 'POST',
      body: JSON.stringify({
        topic,
        payload: typeof payload === 'string' ? payload : JSON.stringify(payload),
        retain,
      }),
    });
  }
  private discoveryTopic(suffix: string): string {
    return `homeassistant/sensor/${this.config.instanceId}_${suffix}/config`;
  }
  private async discover(unit: string | null): Promise<void> {
    const windowName = `${this.config.windowHours.toString()} Hours`;
    const metrics = [
      { id: 'baseline', name: `Baseline ${windowName}`, key: 'baseline', unit: unit ?? undefined },
      {
        id: 'above_baseline',
        name: `Above Baseline ${windowName}`,
        key: 'above_baseline_percent',
        unit: '%',
      },
      { id: 'regime', name: 'Price Regime', key: 'regime' },
      ...(this.config.mode === 'recurring'
        ? [{ id: 'tier', name: 'Observed Price Tier', key: 'tier' }]
        : []),
    ];
    // A retained discovery config must be deleted explicitly when switching to frequent mode.
    if (this.config.mode === 'frequent') await this.publish(this.discoveryTopic('tier'), '', true);
    for (const metric of metrics) {
      const id = `${this.config.instanceId}_${metric.id}`;
      await this.publish(
        this.discoveryTopic(metric.id),
        {
          name: metric.name,
          object_id: id,
          unique_id: id,
          state_topic: `${this.topic}/state`,
          json_attributes_topic: `${this.topic}/state`,
          value_template: `{{ value_json.${metric.key} }}`,
          unit_of_measurement: metric.unit,
          expire_after: Math.max(180, this.config.pollSeconds * 3),
          device: {
            identifiers: [this.config.instanceId],
            name: this.config.name,
            manufacturer: 'ReDx',
          },
        },
        true,
      );
    }
    this.discoveryUnit = unit;
  }
  async cycle(): Promise<void> {
    const now = this.now();
    try {
      const sourceEntityId = sourceAt(this.config.sourceEntityId, this.config.sourceChanges, now);
      const source = await this.request<HaState>(
        `/api/states/${encodeURIComponent(sourceEntityId)}`,
      );
      const updated = Date.parse(source.last_updated);
      const end =
        typeof source.attributes?.end_time === 'string'
          ? Date.parse(source.attributes.end_time)
          : NaN;
      const stale =
        !Number.isFinite(updated) ||
        updated > now + 60_000 ||
        now - updated > this.config.maxSourceAgeSeconds * 1000 ||
        (Number.isFinite(end) && now > end + 60_000);
      const current = stale ? null : numericState(source.state);
      const start = new Date(now - this.config.windowHours * 3600_000).toISOString();
      const rows = await this.request<unknown>(
        `/api/history/period/${encodeURIComponent(start)}?filter_entity_id=${encodeURIComponent(sourceEntityId)}&significant_changes_only`,
      );
      if (!Array.isArray(rows) || (rows[0] !== undefined && !Array.isArray(rows[0])))
        throw new Error('Invalid HA history response');
      const history = (rows[0] ?? []) as HaState[];
      const changes: PriceChange[] = history.map((row) => ({
        at: Date.parse(row.last_changed),
        price: numericState(row.state),
      }));
      const result = evaluatePrice(
        changes,
        now,
        this.config.windowHours * 3600_000,
        current,
        this.config.quantile,
        this.config.minCoverage,
        this.config.mode === 'recurring',
      );
      const regime = classifyPrice(result.aboveBaselinePercent, this.config.thresholdPercent);
      const unit =
        typeof source.attributes?.unit_of_measurement === 'string'
          ? source.attributes.unit_of_measurement
          : null;
      if (this.discoveryUnit !== unit) await this.discover(unit);
      await this.publish(`${this.topic}/state`, {
        source_entity_id: sourceEntityId,
        window_hours: this.config.windowHours,
        percentile: this.config.quantile,
        coverage: result.coverage,
        source_stale: stale,
        current_price: current,
        observed_prices: result.observedPrices,
        highest_observed_tier: result.maxTier,
        baseline: result.baseline ?? 'unavailable',
        above_baseline_percent: result.aboveBaselinePercent ?? 'unavailable',
        regime: regime ?? 'unavailable',
        tier: result.tier ?? 'unavailable',
      });
      if (regime === null) {
        log('warn', 'price_unavailable');
        return;
      }
      if (regime !== this.appliedRegime) {
        this.appliedRegime = regime;
        this.applied.clear();
      }
      const actions = this.config.actions[regime];
      for (const [index, action] of actions.entries()) {
        if (this.applied.has(index)) continue;
        try {
          const target = await this.request<HaState>(
            `/api/states/${encodeURIComponent(action.entityId)}`,
          );
          if (target.state === 'unavailable' || target.state === 'unknown')
            throw new Error('Target unavailable');
          const alreadyDesired =
            action.service === 'turn_off'
              ? target.state === 'off'
              : action.service === 'turn_on' && target.state === 'on';
          if (!alreadyDesired)
            await this.request(`/api/services/${action.domain}/${action.service}`, {
              method: 'POST',
              body: JSON.stringify({ ...action.data, entity_id: action.entityId }),
            });
          this.applied.add(index);
          log('info', 'load_policy_applied', {
            regime,
            entity: action.entityId,
            service: action.service,
            alreadyDesired,
          });
        } catch {
          log('error', 'load_action_failed', {
            regime,
            entity: action.entityId,
            service: action.service,
          });
        }
      }
      log('info', 'price_evaluated', {
        regime,
        current,
        baseline: result.baseline,
        coverage: result.coverage,
      });
    } catch {
      log('error', 'energy_cycle_failed');
      if (this.discoveryUnit !== undefined) {
        try {
          await this.publish(`${this.topic}/state`, {
            baseline: 'unavailable',
            above_baseline_percent: 'unavailable',
            regime: 'unavailable',
            tier: 'unavailable',
          });
        } catch {
          /* MQTT expiration fails closed */
        }
      }
    }
  }
}
