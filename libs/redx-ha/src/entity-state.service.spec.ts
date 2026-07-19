import { describe, expect, it } from 'vitest';

import { EntityStateService } from './entity-state.service.js';

describe('EntityStateService', () => {
  it('stores and retrieves entity state', () => {
    const store = new EntityStateService();
    const state = {
      state: 'on',
      attributes: { brightness: 200 },
      lastUpdated: '2024-01-01T00:00:00Z',
    };

    store.upsert('light.kitchen', state);

    expect(store.get('light.kitchen')).toEqual(state);
    expect(store.getAll().get('light.kitchen')).toEqual(state);
  });
});
