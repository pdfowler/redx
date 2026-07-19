import { describe, expect, it } from 'vitest';

import {
  AUTOMATION_MODULE_METADATA,
  AutomationModule,
} from '../decorators/automation-module.decorator.js';
import { OnEvent } from '../decorators/on-event.decorator.js';
import { OnInterval } from '../decorators/on-interval.decorator.js';
import { OnState } from '../decorators/on-state.decorator.js';
import { extractAutomationMetadata } from './automation.metadata.js';

@AutomationModule({ name: 'TestModule' })
class TestAutomation {
  @OnState('sensor.door', { to: 'open' })
  onDoor(): void {}

  @OnEvent('custom.event')
  onCustom(): void {}

  @OnInterval(1000)
  onTick(): void {}
}

describe('extractAutomationMetadata', () => {
  it('collects decorator metadata for state, event, and interval handlers', () => {
    const meta = extractAutomationMetadata(TestAutomation);

    expect(meta.moduleOptions).toEqual({ name: 'TestModule' });
    expect(meta.stateHandlers).toHaveLength(1);
    expect(meta.stateHandlers[0]).toMatchObject({
      method: 'onDoor',
      entityId: 'sensor.door',
      config: { to: 'open' },
    });

    expect(meta.eventHandlers).toHaveLength(1);
    expect(meta.eventHandlers[0]).toMatchObject({
      method: 'onCustom',
      type: 'custom.event',
    });

    expect(meta.intervalHandlers).toHaveLength(1);
    expect(meta.intervalHandlers[0]).toMatchObject({
      method: 'onTick',
      ms: 1000,
    });

    expect(Reflect.getMetadata(AUTOMATION_MODULE_METADATA, TestAutomation)).toEqual({
      name: 'TestModule',
    });
  });
});
