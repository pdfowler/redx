import { Injectable } from '@nestjs/common';

export interface EntityState {
  state: unknown;
  attributes?: Record<string, unknown>;
  lastUpdated?: string;
  lastChanged?: string;
}

/**
 * Very simple in-memory state store keyed by entity_id.
 * In Phase 3, this will be backed by Home Assistant WebSocket updates
 * and TypeBox validation.
 */
@Injectable()
export class EntityStateService {
  private readonly state = new Map<string, EntityState>();

  upsert(entityId: string, value: EntityState): void {
    this.state.set(entityId, value);
  }

  get(entityId: string): EntityState | undefined {
    return this.state.get(entityId);
  }

  getAll(): ReadonlyMap<string, EntityState> {
    return this.state;
  }
}
