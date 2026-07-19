import type {
  CommandDeliveryTrace,
  LightingCommandSink,
  PolicyResult,
  RoomPolicyEvent,
} from './contracts.js';
import type { RoomLightingPolicy } from './room-lighting-policy.js';

export class RoomLightingPolicyRuntime {
  constructor(
    private readonly policy: RoomLightingPolicy,
    private readonly sink: LightingCommandSink,
  ) {}

  async process(
    event: RoomPolicyEvent,
  ): Promise<{ results: readonly PolicyResult[]; deliveries: readonly CommandDeliveryTrace[] }> {
    const results = this.policy.process(event);
    const deliveries: CommandDeliveryTrace[] = [];
    for (const result of results) {
      if (result.command === undefined) continue;
      try {
        deliveries.push({
          command: result.command,
          delivery: await this.sink.execute(result.command),
        });
      } catch (error) {
        deliveries.push({
          command: result.command,
          delivery: {
            outcome: 'failed',
            commandId: result.command.commandId,
            error: error instanceof Error ? error.message : String(error),
          },
        });
      }
    }
    return { results, deliveries };
  }
}
