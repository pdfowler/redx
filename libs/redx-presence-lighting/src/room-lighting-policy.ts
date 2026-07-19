import type {
  DecisionTrace,
  LightingCommand,
  LightingIntentName,
  PolicyResult,
  PolicySnapshot,
  RoomLightingPolicyConfig,
  RoomPolicyEvent,
  RoomPolicyPhase,
  RoomPolicyState,
} from './contracts.js';

export class RoomLightingPolicy {
  private readonly configuration = new Map<string, RoomLightingPolicyConfig>();
  private readonly states = new Map<string, RoomPolicyState>();
  private readonly trace: DecisionTrace[] = [];

  constructor(configurations: readonly RoomLightingPolicyConfig[]) {
    for (const config of configurations) {
      this.validateConfiguration(config);
      if (this.configuration.has(config.roomId)) {
        throw new Error(`Duplicate room configuration: ${config.roomId}`);
      }
      this.configuration.set(config.roomId, config);
      this.states.set(config.roomId, { phase: 'vacant', lastEventAt: -1, commandSequence: 0 });
    }
  }

  process(event: RoomPolicyEvent): readonly PolicyResult[] {
    this.validateTimestamp(event.at);
    if (event.type === 'tick') {
      return [...this.configuration.keys()].map((roomId) => this.processRoom(roomId, event));
    }
    return [this.processRoom(event.roomId, event)];
  }

  getState(roomId: string): Readonly<RoomPolicyState> {
    return { ...this.requireState(roomId) };
  }

  getTrace(): readonly DecisionTrace[] {
    return [...this.trace];
  }

  snapshot(): PolicySnapshot {
    return {
      version: 1,
      rooms: Object.fromEntries(
        [...this.states.entries()].map(([roomId, state]) => [roomId, { ...state }]),
      ),
    };
  }

  restore(snapshot: PolicySnapshot): void {
    const roomIds = Object.keys(snapshot.rooms);
    if (
      roomIds.length !== this.configuration.size ||
      roomIds.some((roomId) => !this.configuration.has(roomId))
    ) {
      throw new Error('Snapshot rooms do not match policy configuration');
    }
    const restored = new Map<string, RoomPolicyState>();
    for (const [roomId, state] of Object.entries(snapshot.rooms)) {
      this.validateState(roomId, state);
      restored.set(roomId, { ...state });
    }
    this.states.clear();
    for (const [roomId, state] of restored) this.states.set(roomId, state);
  }

  private processRoom(roomId: string, event: RoomPolicyEvent): PolicyResult {
    const previous = this.requireState(roomId);
    if (event.at < previous.lastEventAt) {
      return this.record(
        roomId,
        event,
        previous.phase,
        previous.phase,
        'rejected_stale_event',
        false,
      );
    }

    if (event.type === 'tick') {
      return this.handleTick(roomId, previous, event);
    }
    if (event.type === 'manual_override') {
      return this.handleManualOverride(roomId, previous, event);
    }
    return this.handlePresence(roomId, previous, event);
  }

  private handlePresence(
    roomId: string,
    previous: RoomPolicyState,
    event: Extract<RoomPolicyEvent, { type: 'presence' }>,
  ): PolicyResult {
    if (event.occupied) {
      if (previous.phase === 'manual_hold') {
        return this.record(
          roomId,
          event,
          previous.phase,
          previous.phase,
          'manual_hold_preserved',
          true,
          { ...previous, lastEventAt: event.at },
        );
      }
      if (previous.phase === 'occupied') {
        return this.record(
          roomId,
          event,
          previous.phase,
          previous.phase,
          'duplicate_occupied_presence',
          true,
          { ...previous, lastEventAt: event.at },
        );
      }
      const restore =
        previous.restorableUntilAt !== undefined && event.at <= previous.restorableUntilAt;
      const next: RoomPolicyState = {
        phase: 'occupied',
        lastEventAt: event.at,
        commandSequence: previous.commandSequence,
      };
      return this.record(
        roomId,
        event,
        previous.phase,
        next.phase,
        restore ? 'presence_restored' : 'presence_confirmed',
        true,
        next,
        restore ? 'restore' : 'normal',
      );
    }

    if (previous.phase === 'manual_hold') {
      if (event.at <= (previous.manualHoldAt ?? Number.NEGATIVE_INFINITY)) {
        return this.record(
          roomId,
          event,
          previous.phase,
          previous.phase,
          'manual_hold_waiting_for_newer_vacancy',
          true,
          previous,
        );
      }
      const next: RoomPolicyState = {
        phase: 'vacant',
        lastEventAt: event.at,
        commandSequence: previous.commandSequence,
      };
      return this.record(
        roomId,
        event,
        previous.phase,
        next.phase,
        'manual_hold_cleared_by_vacancy',
        true,
        next,
      );
    }
    if (previous.phase === 'vacant' || previous.phase === 'grace') {
      return this.record(
        roomId,
        event,
        previous.phase,
        previous.phase,
        'duplicate_vacant_presence',
        true,
        { ...previous, lastEventAt: event.at },
      );
    }

    const config = this.requireConfiguration(roomId);
    const restorableUntilAt =
      config.restorationWindowMs === undefined || config.restorationWindowMs === 0
        ? undefined
        : event.at + config.restorationWindowMs;
    if (config.gracePeriodMs === 0) {
      const next: RoomPolicyState = {
        phase: 'vacant',
        lastEventAt: event.at,
        restorableUntilAt,
        commandSequence: previous.commandSequence,
      };
      return this.record(
        roomId,
        event,
        previous.phase,
        next.phase,
        'vacancy_without_grace',
        true,
        next,
        'off',
      );
    }
    const next: RoomPolicyState = {
      phase: 'grace',
      lastEventAt: event.at,
      graceStartedAt: event.at,
      restorableUntilAt,
      commandSequence: previous.commandSequence,
    };
    return this.record(
      roomId,
      event,
      previous.phase,
      next.phase,
      'vacancy_grace_started',
      true,
      next,
      'grace',
    );
  }

  private handleManualOverride(
    roomId: string,
    previous: RoomPolicyState,
    event: Extract<RoomPolicyEvent, { type: 'manual_override' }>,
  ): PolicyResult {
    if (previous.phase === 'vacant') {
      return this.record(
        roomId,
        event,
        previous.phase,
        previous.phase,
        'manual_change_while_vacant',
        true,
        { ...previous, lastEventAt: event.at },
      );
    }
    if (previous.phase === 'manual_hold') {
      return this.record(
        roomId,
        event,
        previous.phase,
        previous.phase,
        'duplicate_manual_hold',
        true,
        { ...previous, lastEventAt: event.at },
      );
    }
    const next: RoomPolicyState = {
      phase: 'manual_hold',
      lastEventAt: event.at,
      manualHoldAt: event.at,
      commandSequence: previous.commandSequence,
    };
    return this.record(
      roomId,
      event,
      previous.phase,
      next.phase,
      'manual_override_observed',
      true,
      next,
    );
  }

  private handleTick(
    roomId: string,
    previous: RoomPolicyState,
    event: Extract<RoomPolicyEvent, { type: 'tick' }>,
  ): PolicyResult {
    if (previous.phase !== 'grace' || previous.graceStartedAt === undefined) {
      return this.record(
        roomId,
        event,
        previous.phase,
        previous.phase,
        'no_grace_expiry_due',
        true,
        { ...previous, lastEventAt: event.at },
      );
    }
    const config = this.requireConfiguration(roomId);
    if (event.at < previous.graceStartedAt + config.gracePeriodMs) {
      return this.record(
        roomId,
        event,
        previous.phase,
        previous.phase,
        'grace_still_active',
        true,
        { ...previous, lastEventAt: event.at },
      );
    }
    const next: RoomPolicyState = {
      phase: 'vacant',
      lastEventAt: event.at,
      restorableUntilAt: previous.restorableUntilAt,
      commandSequence: previous.commandSequence,
    };
    return this.record(
      roomId,
      event,
      previous.phase,
      next.phase,
      'grace_expired',
      true,
      next,
      'off',
    );
  }

  private record(
    roomId: string,
    event: RoomPolicyEvent,
    previousPhase: RoomPolicyPhase,
    nextPhase: RoomPolicyPhase,
    reason: string,
    accepted: boolean,
    nextState?: RoomPolicyState,
    intent?: LightingIntentName,
  ): PolicyResult {
    const commandState =
      intent === undefined || nextState === undefined
        ? nextState
        : { ...nextState, commandSequence: nextState.commandSequence + 1 };
    if (commandState !== undefined && accepted) this.states.set(roomId, commandState);
    const command =
      intent === undefined || commandState === undefined
        ? undefined
        : this.commandFor(roomId, intent, event, commandState.commandSequence);
    const trace: DecisionTrace = {
      roomId,
      at: event.at,
      event: event.type,
      previousPhase,
      nextPhase,
      reason,
      accepted,
      sequence: commandState?.commandSequence ?? this.requireState(roomId).commandSequence,
      command,
    };
    this.trace.push(trace);
    return { trace, command };
  }

  private commandFor(
    roomId: string,
    intent: LightingIntentName,
    event: RoomPolicyEvent,
    sequence: number,
  ): LightingCommand {
    const config = this.requireConfiguration(roomId);
    return {
      commandId: `${roomId}:${sequence.toString()}`,
      roomId,
      outputId: config.outputId,
      intent,
      causedBy: event.type,
      at: event.at,
    };
  }

  private requireConfiguration(roomId: string): RoomLightingPolicyConfig {
    const config = this.configuration.get(roomId);
    if (config === undefined) throw new Error(`Unknown room: ${roomId}`);
    return config;
  }

  private requireState(roomId: string): RoomPolicyState {
    this.requireConfiguration(roomId);
    const state = this.states.get(roomId);
    if (state === undefined) throw new Error(`Missing state for room: ${roomId}`);
    return state;
  }

  private validateConfiguration(config: RoomLightingPolicyConfig): void {
    if (config.roomId.trim() === '' || config.outputId.trim() === '')
      throw new Error('Room configuration requires roomId and outputId');
    if (!Number.isSafeInteger(config.gracePeriodMs) || config.gracePeriodMs < 0)
      throw new Error(`Invalid grace period for ${config.roomId}`);
    for (const intent of ['normal', 'grace', 'off'] as const) {
      if (!config.intents.includes(intent))
        throw new Error(`Intent ${intent} is required for ${config.roomId}`);
    }
    if (
      config.restorationWindowMs !== undefined &&
      (!Number.isSafeInteger(config.restorationWindowMs) || config.restorationWindowMs < 0)
    ) {
      throw new Error(`Invalid restoration window for ${config.roomId}`);
    }
    if ((config.restorationWindowMs ?? 0) > 0 && !config.intents.includes('restore')) {
      throw new Error(
        `Intent restore is required when restoration is enabled for ${config.roomId}`,
      );
    }
  }

  private validateTimestamp(at: number): void {
    if (!Number.isSafeInteger(at) || at < 0)
      throw new Error(`Invalid event timestamp: ${at.toString()}`);
  }

  private validateState(roomId: string, state: RoomPolicyState): void {
    if (!Number.isSafeInteger(state.lastEventAt) || state.lastEventAt < -1)
      throw new Error(`Invalid last event timestamp for ${roomId}`);
    if (!Number.isSafeInteger(state.commandSequence) || state.commandSequence < 0)
      throw new Error(`Invalid command sequence for ${roomId}`);
    if (state.phase === 'grace' && state.graceStartedAt === undefined)
      throw new Error(`Grace state requires graceStartedAt for ${roomId}`);
    if (state.phase === 'manual_hold' && state.manualHoldAt === undefined)
      throw new Error(`Manual hold requires manualHoldAt for ${roomId}`);
    if (
      state.restorableUntilAt !== undefined &&
      (!Number.isSafeInteger(state.restorableUntilAt) || state.restorableUntilAt < 0)
    )
      throw new Error(`Invalid restoration timestamp for ${roomId}`);
  }
}
