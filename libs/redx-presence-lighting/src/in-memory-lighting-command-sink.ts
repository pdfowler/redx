import type { CommandDelivery, LightingCommand, LightingCommandSink } from './contracts.js';

/** A simulation-only output adapter used for deterministic replay and tests. */
export class InMemoryLightingCommandSink implements LightingCommandSink {
  private readonly commands: LightingCommand[] = [];

  execute(command: LightingCommand): Promise<CommandDelivery> {
    this.commands.push(command);
    return Promise.resolve({ outcome: 'succeeded', commandId: command.commandId });
  }

  getCommands(): readonly LightingCommand[] {
    return [...this.commands];
  }
}
