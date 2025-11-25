import { AutomationModule, OnInterval, OnState } from '@redxdev/core';

@AutomationModule({ name: 'ExampleAutomation' })
export class ExampleAutomation {
  @OnInterval(5000)
  onTick(): void {
    console.log('[ExampleAutomation] tick');
  }

  @OnState('binary_sensor.side_door', { to: 'on', ignoreUnchanged: true })
  onSideDoorChange(oldState?: string, newState?: string): void {
    console.log('[ExampleAutomation] side door changed', { oldState, newState });
  }
}
