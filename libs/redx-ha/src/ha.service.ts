import { Injectable } from '@nestjs/common';

import type { EntityState } from './entity-state.service.js';
import { EntityStateService } from './entity-state.service.js';

/**
 * Placeholder Home Assistant service.
 * Future versions will:
 * - talk to HA's services API
 * - provide helpers for common domains
 * - handle auth and base URL configuration
 */
@Injectable()
export class HaService {
  constructor(private readonly entityState: EntityStateService) {}

  call(domain: string, service: string, data: Record<string, unknown>): void {
    // For now we just log the intended call.
    console.log(`[HA] call ${domain}.${service}`, data);
  }

  getState(entityId: string): EntityState | undefined {
    return this.entityState.get(entityId);
  }
}
