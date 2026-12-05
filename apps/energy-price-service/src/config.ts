import { sourceAt, type SourceChange } from '../../../libs/redx-energy/src/source-schedule.js';

export interface LoadAction {
  domain: string;
  service: string;
  entityId: string;
  data?: Record<string, unknown>;
}
export interface Config {
  haUrl: string;
  sourceEntityId: string;
  sourceChanges: SourceChange[];
  instanceId: string;
  name: string;
  mode: 'recurring' | 'frequent';
  windowHours: number;
  quantile: number;
  minCoverage: number;
  pollSeconds: number;
  maxSourceAgeSeconds: number;
  thresholdPercent: number;
  actions: { above: LoadAction[]; baseline: LoadAction[] };
}
const entityPattern = /^[a-z0-9_]+\.[a-z0-9_]+$/;
const identifierPattern = /^[a-z0-9_]+$/;
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Validate untrusted JSON once, before connecting or publishing discovery. */
export function parseConfig(value: unknown): Config {
  if (!record(value)) throw new Error('Configuration must be an object');
  if ('officeEntityId' in value || 'humidifierEntityId' in value || 'tiered' in value)
    throw new Error('Legacy configuration requires migration to mode and actions');
  const { haUrl, sourceEntityId } = value;
  if (typeof haUrl !== 'string') throw new Error('haUrl must be an HTTP(S) URL');
  const url = new URL(haUrl);
  if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.search || url.hash)
    throw new Error('haUrl must be HTTP(S), without credentials, query, or fragment');
  if (typeof sourceEntityId !== 'string' || !entityPattern.test(sourceEntityId))
    throw new Error('sourceEntityId must be an entity ID');
  const instanceId = value.instanceId ?? 'redx_energy_price';
  const name = value.name ?? 'ReDx Energy Price';
  const mode = value.mode ?? 'recurring';
  if (typeof instanceId !== 'string' || !identifierPattern.test(instanceId))
    throw new Error('instanceId must contain only lowercase letters, digits and underscores');
  if (typeof name !== 'string' || !name.trim()) throw new Error('name must be a nonempty string');
  if (mode !== 'recurring' && mode !== 'frequent')
    throw new Error('mode must be recurring or frequent');
  const numbers = {
    windowHours: value.windowHours ?? 24,
    quantile: value.quantile ?? 0.2,
    minCoverage: value.minCoverage ?? 0.95,
    pollSeconds: value.pollSeconds ?? 60,
    maxSourceAgeSeconds: value.maxSourceAgeSeconds ?? 86400,
    thresholdPercent: value.thresholdPercent ?? 0,
  };
  for (const [key, number] of Object.entries(numbers))
    if (typeof number !== 'number' || !Number.isFinite(number))
      throw new Error(`${key} must be a finite number`);
  const n = numbers as Record<keyof typeof numbers, number>;
  if (
    !(n.windowHours > 0 && n.windowHours <= 720) ||
    !(n.quantile > 0 && n.quantile <= 1) ||
    !(n.minCoverage > 0 && n.minCoverage <= 1) ||
    !(n.pollSeconds >= 10 && n.pollSeconds <= 86400) ||
    !(n.maxSourceAgeSeconds > 0)
  )
    throw new Error('Numeric configuration outside supported range');
  const sourceChanges = value.sourceChanges ?? [];
  if (
    !Array.isArray(sourceChanges) ||
    !sourceChanges.every(
      (item) =>
        record(item) &&
        typeof item.effectiveAt === 'string' &&
        /^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(item.effectiveAt) &&
        Number.isFinite(Date.parse(item.effectiveAt)) &&
        typeof item.entityId === 'string' &&
        entityPattern.test(item.entityId),
    )
  )
    throw new Error('sourceChanges must contain valid timestamps with timezone and entity IDs');
  sourceAt(sourceEntityId, sourceChanges as SourceChange[], Date.now());
  const actionsValue = value.actions ?? {};
  if (!record(actionsValue)) throw new Error('actions must be an object');
  const readActions = (key: 'above' | 'baseline'): LoadAction[] => {
    const list = actionsValue[key] ?? [];
    if (!Array.isArray(list)) throw new Error(`actions.${key} must be an array`);
    return list.map((action: unknown) => {
      if (
        !record(action) ||
        typeof action.domain !== 'string' ||
        !identifierPattern.test(action.domain) ||
        typeof action.service !== 'string' ||
        !identifierPattern.test(action.service) ||
        typeof action.entityId !== 'string' ||
        !entityPattern.test(action.entityId) ||
        (action.data !== undefined && !record(action.data))
      )
        throw new Error(`Invalid actions.${key} entry`);
      if (record(action.data) && 'entity_id' in action.data)
        throw new Error('action.data cannot override entity_id');
      return {
        domain: action.domain,
        service: action.service,
        entityId: action.entityId,
        ...(action.data ? { data: action.data } : {}),
      };
    });
  };
  return {
    haUrl: haUrl.replace(/\/$/, ''),
    sourceEntityId,
    sourceChanges: sourceChanges as SourceChange[],
    instanceId,
    name,
    mode,
    ...n,
    actions: { above: readActions('above'), baseline: readActions('baseline') },
  };
}
