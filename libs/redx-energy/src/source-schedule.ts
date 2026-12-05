/** A source change must specify an ISO timestamp with an explicit UTC offset. */
export interface SourceChange {
  effectiveAt: string;
  entityId: string;
}

/** Choose a source without mixing history across tariff feeds. */
export function sourceAt(initial: string, changes: readonly SourceChange[], now: number): string {
  if (initial.trim() === '' || !Number.isFinite(now)) throw new Error('Invalid source schedule');
  let chosen = initial;
  let latest = -Infinity;
  for (const change of changes) {
    const at = Date.parse(change.effectiveAt);
    if (
      change.entityId.trim() === '' ||
      !Number.isFinite(at) ||
      !/T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/i.test(change.effectiveAt)
    ) {
      throw new Error('Invalid source schedule');
    }
    if (at <= now && at >= latest) {
      chosen = change.entityId;
      latest = at;
    }
  }
  return chosen;
}
