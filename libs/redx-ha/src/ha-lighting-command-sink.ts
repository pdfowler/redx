import type {
  CommandDelivery,
  LightingCommand,
  LightingCommandSink,
  LightingIntentName,
} from '@redxdev/presence-lighting';

export interface HaServiceRoute {
  domain: string;
  service: string;
  target?: Readonly<Record<string, unknown>>;
  data?: Readonly<Record<string, unknown>>;
}

export type HaLightingRoutes = Readonly<
  Partial<Record<string, Partial<Record<LightingIntentName, HaServiceRoute>>>>
>;

export interface HaLightingCommandSinkOptions {
  baseUrl: string;
  token: string;
  routes: HaLightingRoutes;
  fetchFn?: typeof fetch;
}

/** Executes policy commands through HA's REST service API. It owns all HA-specific routing. */
export class HaLightingCommandSink implements LightingCommandSink {
  private readonly fetchFn: typeof fetch;

  constructor(private readonly options: HaLightingCommandSinkOptions) {
    if (options.baseUrl.trim() === '' || options.token.trim() === '')
      throw new Error('HA baseUrl and token are required');
    this.fetchFn = options.fetchFn ?? fetch;
  }

  async execute(command: LightingCommand): Promise<CommandDelivery> {
    const route = this.options.routes[command.outputId]?.[command.intent];
    if (route === undefined)
      return {
        outcome: 'failed',
        commandId: command.commandId,
        error: `No HA route for ${command.outputId}:${command.intent}`,
      };

    try {
      const response = await this.fetchFn(
        `${this.options.baseUrl.replace(/\/$/, '')}/api/services/${route.domain}/${route.service}`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${this.options.token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ target: route.target, ...route.data }),
        },
      );
      if (response.ok) return { outcome: 'succeeded', commandId: command.commandId };
      return {
        outcome: 'failed',
        commandId: command.commandId,
        error: `HA service returned ${response.status.toString()}`,
      };
    } catch (error) {
      return {
        outcome: 'failed',
        commandId: command.commandId,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }
}
