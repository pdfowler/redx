import type {
  CommandDelivery,
  LightingCommand,
  LightingCommandSink,
  RoomLightingPolicyRuntime,
  RoomPolicyEvent,
  TimeProfile,
  TimeProfileTargetCapabilities,
} from '@redxdev/presence-lighting';
import { TimeProfileProvider } from '@redxdev/presence-lighting';

import type { HaLightingRoutes, HaServiceRoute } from './ha-lighting-command-sink.js';

export interface HaWebSocketLike {
  send(data: string): void;
  close(): void;
  onopen: (() => void) | null;
  onclose: (() => void) | null;
  onerror: (() => void) | null;
  onmessage: ((event: { data: string }) => void) | null;
}

export interface HaWebSocketRoomBinding {
  roomId: string;
  occupancyEntityId: string;
  controlledEntityIds: readonly string[];
  /** Optional HA binary sensor that permits automatic arrival lighting for this room. */
  autoOnEligibilityEntityId?: string;
  /** Optional deterministic baseline for normal automatic-arrival lighting. */
  timeProfile?: HaTimeProfileBinding;
}

export interface HaTimeProfileBinding extends TimeProfile {
  timeZone: string;
  modeEntityId?: string;
}

export interface HaWebSocketPolicyBridgeOptions {
  url: string;
  token: string;
  routes: HaLightingRoutes;
  rooms: readonly HaWebSocketRoomBinding[];
  runtime: RoomLightingPolicyRuntime;
  webSocketFactory?: (url: string) => HaWebSocketLike;
  now?: () => number;
  reconnectDelayMs?: number;
}

interface HaMessage {
  id?: number;
  type?: string;
  success?: boolean;
  result?: unknown;
  error?: { message?: string };
  event?: { variables?: { trigger?: Record<string, unknown> } };
}

/**
 * A single authenticated HA WebSocket connection that both consumes settled
 * occupancy/light events and issues the policy's HA service calls.
 */
export class HaWebSocketPolicyBridge implements LightingCommandSink {
  private readonly occupancyByEntity = new Map<string, HaWebSocketRoomBinding>();
  private readonly controlledByEntity = new Map<string, HaWebSocketRoomBinding>();
  private readonly eligibilityByEntity = new Map<string, HaWebSocketRoomBinding>();
  private readonly modeByEntity = new Map<string, HaWebSocketRoomBinding>();
  private readonly occupancyStateByRoom = new Map<string, boolean>();
  private readonly eligibleByRoom = new Map<string, boolean>();
  private readonly modeByRoom = new Map<string, string | undefined>();
  private readonly profilesByRoom = new Map<string, TimeProfileProvider>();
  private readonly currentStateByEntity = new Map<string, HaEntityState>();
  private readonly restorationByRoom = new Map<string, readonly HaEntityState[]>();
  private readonly pending = new Map<
    number,
    { resolve: (message: HaMessage) => void; reject: (error: Error) => void }
  >();
  private readonly suppressManualUntil = new Map<string, number>();
  private readonly now: () => number;
  private socket: HaWebSocketLike | undefined;
  private nextId = 1;
  private stopped = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly options: HaWebSocketPolicyBridgeOptions) {
    if (options.url.trim() === '' || options.token.trim() === '')
      throw new Error('HA WebSocket url and token are required');
    this.now = options.now ?? Date.now;
    for (const room of options.rooms) {
      if (room.roomId.trim() === '' || room.occupancyEntityId.trim() === '')
        throw new Error('HA room binding requires roomId and occupancyEntityId');
      this.occupancyByEntity.set(room.occupancyEntityId, room);
      this.eligibleByRoom.set(room.roomId, room.autoOnEligibilityEntityId === undefined);
      if (room.autoOnEligibilityEntityId !== undefined)
        this.eligibilityByEntity.set(room.autoOnEligibilityEntityId, room);
      if (room.timeProfile !== undefined) {
        this.profilesByRoom.set(room.roomId, new TimeProfileProvider(room.timeProfile));
        if (room.timeProfile.modeEntityId !== undefined)
          this.modeByEntity.set(room.timeProfile.modeEntityId, room);
      }
      for (const entityId of room.controlledEntityIds) this.controlledByEntity.set(entityId, room);
    }
  }

  start(): void {
    if (this.socket !== undefined || this.reconnectTimer !== undefined)
      throw new Error('HA WebSocket bridge is already started');
    this.stopped = false;
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    if (this.reconnectTimer !== undefined) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = undefined;
    this.socket?.close();
    this.socket = undefined;
  }

  async execute(command: LightingCommand): Promise<CommandDelivery> {
    if (command.intent === 'grace') this.captureRestoration(command.roomId);
    if (command.intent === 'restore') return this.restore(command);
    const route = this.options.routes[command.outputId]?.[command.intent];
    if (route === undefined)
      return {
        outcome: 'failed',
        commandId: command.commandId,
        error: `No HA route for ${command.outputId}:${command.intent}`,
      };
    if (command.intent === 'normal') return this.executeNormalRoute(command, route);
    try {
      const targets = entityIds(route.target);
      const until = this.now() + 5_000;
      for (const entityId of targets) this.suppressManualUntil.set(entityId, until);
      const response = await this.request({
        type: 'call_service',
        domain: route.domain,
        service: route.service,
        service_data: route.data,
        target: route.target,
      });
      if (response.success) return { outcome: 'succeeded', commandId: command.commandId };
      return {
        outcome: 'failed',
        commandId: command.commandId,
        error: response.error?.message ?? 'HA service call failed',
      };
    } catch (error) {
      return {
        outcome: 'failed',
        commandId: command.commandId,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  private connect(): void {
    const factory =
      this.options.webSocketFactory ??
      ((url: string): HaWebSocketLike => new WebSocket(url) as unknown as HaWebSocketLike);
    this.socket = factory(this.options.url);
    this.socket.onmessage = (event) => {
      void this.handleMessage(event.data);
    };
    this.socket.onerror = () => {
      this.rejectPending(new Error('HA WebSocket error'));
    };
    this.socket.onclose = () => {
      this.socket = undefined;
      this.rejectPending(new Error('HA WebSocket closed'));
      this.scheduleReconnect();
    };
  }

  private scheduleReconnect(): void {
    if (this.stopped || this.reconnectTimer !== undefined) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = undefined;
      if (!this.stopped) this.connect();
    }, this.options.reconnectDelayMs ?? 5_000);
  }

  private async handleMessage(raw: string): Promise<void> {
    const message = JSON.parse(raw) as HaMessage;
    if (message.type === 'auth_required') {
      this.send({ type: 'auth', access_token: this.options.token });
      return;
    }
    if (message.type === 'auth_ok') {
      await this.reconcileAndSubscribe();
      return;
    }
    if (message.id !== undefined && this.pending.has(message.id)) {
      const pending = this.pending.get(message.id);
      this.pending.delete(message.id);
      pending?.resolve(message);
      return;
    }
    if (message.type === 'event') await this.handleTrigger(message);
  }

  private async reconcileAndSubscribe(): Promise<void> {
    const states = await this.request({ type: 'get_states' });
    if (states.success && Array.isArray(states.result)) {
      for (const state of states.result) await this.reconcileState(state, false);
      for (const state of states.result) await this.reconcileState(state, true);
    }
    await this.request({
      type: 'subscribe_trigger',
      trigger: {
        platform: 'state',
        entity_id: [
          ...this.occupancyByEntity.keys(),
          ...this.controlledByEntity.keys(),
          ...this.eligibilityByEntity.keys(),
          ...this.modeByEntity.keys(),
        ],
      },
    });
  }

  private async reconcileState(state: unknown, processOccupancy: boolean): Promise<void> {
    if (typeof state !== 'object' || state === null) return;
    const value = state as { entity_id?: unknown; state?: unknown; attributes?: unknown };
    if (typeof value.entity_id !== 'string') return;
    const current = entityState(value, value.entity_id);
    if (current === undefined) return;
    this.rememberState(current);
    const room = this.occupancyByEntity.get(current.entity_id);
    if (room !== undefined) {
      this.occupancyStateByRoom.set(room.roomId, current.state === 'on');
      if (processOccupancy) await this.processOccupancy(room);
      return;
    }
    const eligibilityRoom = this.eligibilityByEntity.get(current.entity_id);
    if (eligibilityRoom !== undefined) {
      this.eligibleByRoom.set(eligibilityRoom.roomId, current.state === 'on');
      if (processOccupancy) await this.processOccupancy(eligibilityRoom);
      return;
    }
    const modeRoom = this.modeByEntity.get(current.entity_id);
    if (modeRoom !== undefined) this.rememberMode(modeRoom, current.state);
  }

  private async handleTrigger(message: HaMessage): Promise<void> {
    const trigger = message.event?.variables?.trigger;
    if (trigger === undefined || typeof trigger.entity_id !== 'string') return;
    const entityId = trigger.entity_id;
    const state = entityState(trigger.to_state ?? trigger.new_state, entityId);
    if (state === undefined) return;
    const nextState = state.state;
    this.rememberState(state);
    const occupancyRoom = this.occupancyByEntity.get(entityId);
    if (occupancyRoom !== undefined) {
      this.occupancyStateByRoom.set(occupancyRoom.roomId, nextState === 'on');
      await this.processOccupancy(occupancyRoom);
      return;
    }
    const eligibilityRoom = this.eligibilityByEntity.get(entityId);
    if (eligibilityRoom !== undefined) {
      this.eligibleByRoom.set(eligibilityRoom.roomId, nextState === 'on');
      await this.processOccupancy(eligibilityRoom);
      return;
    }
    const modeRoom = this.modeByEntity.get(entityId);
    if (modeRoom !== undefined) {
      this.rememberMode(modeRoom, nextState);
      return;
    }
    const controlledRoom = this.controlledByEntity.get(entityId);
    if (controlledRoom === undefined) return;
    const suppressedUntil = this.suppressManualUntil.get(entityId) ?? 0;
    if (suppressedUntil >= this.now()) {
      this.suppressManualUntil.delete(entityId);
      return;
    }
    await this.process({ type: 'manual_override', roomId: controlledRoom.roomId, at: this.now() });
  }

  private process(event: RoomPolicyEvent): Promise<unknown> {
    return this.options.runtime.process(event);
  }

  private async processOccupancy(room: HaWebSocketRoomBinding): Promise<void> {
    const occupied = this.occupancyStateByRoom.get(room.roomId) ?? false;
    if (occupied && !this.eligibleByRoom.get(room.roomId)) return;
    await this.process({ type: 'presence', roomId: room.roomId, occupied, at: this.now() });
  }

  private rememberState(state: HaEntityState): void {
    if (this.controlledByEntity.has(state.entity_id))
      this.currentStateByEntity.set(state.entity_id, state);
  }

  private rememberMode(room: HaWebSocketRoomBinding, state: string): void {
    this.modeByRoom.set(
      room.roomId,
      state === 'unavailable' || state === 'unknown' ? undefined : state,
    );
  }

  private async executeNormalRoute(
    command: LightingCommand,
    route: HaServiceRoute,
  ): Promise<CommandDelivery> {
    const profile = this.profilesByRoom.get(command.roomId);
    if (profile === undefined) return this.executeRoute(command.commandId, route);
    const targets = entityIds(route.target);
    if (targets.length === 0) return this.executeRoute(command.commandId, route);
    try {
      for (const entityId of targets) {
        const resolution = profile.resolve({
          at: new Date(command.at),
          timeZone: this.requireRoom(command.roomId).timeProfile?.timeZone ?? 'UTC',
          mode: this.modeByRoom.get(command.roomId),
          capabilities: this.capabilitiesFor(entityId),
        });
        console.info(
          JSON.stringify({
            event: 'time_profile_resolved',
            roomId: command.roomId,
            entityId,
            ...resolution.explanation,
            kind: resolution.kind,
          }),
        );
        if (resolution.kind === 'no_lighting') continue;
        const data = { ...(route.data ?? {}) } as Record<string, unknown>;
        delete data.brightness_pct;
        delete data.brightness;
        delete data.color_temp;
        delete data.color_temp_kelvin;
        Object.assign(data, resolution.attributes);
        this.suppressManualUntil.set(entityId, this.now() + 5_000);
        const response = await this.request({
          type: 'call_service',
          domain: route.domain,
          service: route.service,
          service_data: data,
          target: { entity_id: entityId },
        });
        if (!response.success)
          return {
            outcome: 'failed',
            commandId: command.commandId,
            error: response.error?.message ?? 'HA service call failed',
          };
      }
      return { outcome: 'succeeded', commandId: command.commandId };
    } catch (error) {
      return {
        outcome: 'failed',
        commandId: command.commandId,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  private requireRoom(roomId: string): HaWebSocketRoomBinding {
    const room = this.options.rooms.find((candidate) => candidate.roomId === roomId);
    if (room === undefined) throw new Error(`No HA room binding for ${roomId}`);
    return room;
  }

  private capabilitiesFor(entityId: string): TimeProfileTargetCapabilities {
    const modes = this.currentStateByEntity.get(entityId)?.attributes.supported_color_modes;
    if (!Array.isArray(modes)) return { supportsBrightness: true, supportsColorTempKelvin: false };
    const supported = modes.filter((mode): mode is string => typeof mode === 'string');
    return {
      supportsBrightness: supported.includes('brightness'),
      supportsColorTempKelvin: supported.includes('color_temp'),
    };
  }

  private captureRestoration(roomId: string): void {
    const room = this.options.rooms.find((candidate) => candidate.roomId === roomId);
    if (room === undefined) return;
    const snapshot = room.controlledEntityIds
      .map((entityId) => this.currentStateByEntity.get(entityId))
      .filter((state): state is HaEntityState => state !== undefined)
      .map((state) => ({ ...state, attributes: { ...state.attributes } }));
    if (snapshot.length > 0) this.restorationByRoom.set(roomId, snapshot);
  }

  private async restore(command: LightingCommand): Promise<CommandDelivery> {
    const snapshot = this.restorationByRoom.get(command.roomId);
    if (snapshot === undefined || snapshot.length === 0) {
      const fallback = this.options.routes[command.outputId]?.normal;
      if (fallback === undefined)
        return {
          outcome: 'failed',
          commandId: command.commandId,
          error: `No restoration snapshot or normal HA route for ${command.outputId}`,
        };
      return this.executeRoute(command.commandId, fallback);
    }
    try {
      for (const state of snapshot) await this.restoreEntity(state);
      return { outcome: 'succeeded', commandId: command.commandId };
    } catch (error) {
      return {
        outcome: 'failed',
        commandId: command.commandId,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  private async restoreEntity(state: HaEntityState): Promise<void> {
    const service = state.state === 'on' ? 'turn_on' : 'turn_off';
    const data = service === 'turn_on' ? restorableLightAttributes(state.attributes) : undefined;
    this.suppressManualUntil.set(state.entity_id, this.now() + 5_000);
    const response = await this.request({
      type: 'call_service',
      domain: 'light',
      service,
      service_data: data,
      target: { entity_id: state.entity_id },
    });
    if (!response.success)
      throw new Error(response.error?.message ?? `Failed to restore ${state.entity_id}`);
  }

  private async executeRoute(commandId: string, route: HaServiceRoute): Promise<CommandDelivery> {
    try {
      const targets = entityIds(route.target);
      const until = this.now() + 5_000;
      for (const entityId of targets) this.suppressManualUntil.set(entityId, until);
      const response = await this.request({
        type: 'call_service',
        domain: route.domain,
        service: route.service,
        service_data: route.data,
        target: route.target,
      });
      return response.success
        ? { outcome: 'succeeded', commandId }
        : {
            outcome: 'failed',
            commandId,
            error: response.error?.message ?? 'HA service call failed',
          };
    } catch (error) {
      return {
        outcome: 'failed',
        commandId,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  private request(payload: Record<string, unknown>): Promise<HaMessage> {
    const id = this.nextId++;
    return new Promise<HaMessage>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      try {
        this.send({ id, ...payload });
      } catch (error) {
        this.pending.delete(id);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  private send(payload: Record<string, unknown>): void {
    if (this.socket === undefined) throw new Error('HA WebSocket is not connected');
    this.socket.send(JSON.stringify(payload));
  }

  private rejectPending(error: Error): void {
    for (const { reject } of this.pending.values()) reject(error);
    this.pending.clear();
  }
}

interface HaEntityState {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
}

function entityState(value: unknown, entityId: string): HaEntityState | undefined {
  if (
    typeof value !== 'object' ||
    value === null ||
    typeof (value as { state?: unknown }).state !== 'string'
  )
    return undefined;
  const attributes = (value as { attributes?: unknown }).attributes;
  return {
    entity_id: entityId,
    state: (value as { state: string }).state,
    attributes:
      typeof attributes === 'object' && attributes !== null
        ? { ...(attributes as Record<string, unknown>) }
        : {},
  };
}

function restorableLightAttributes(
  attributes: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  const keys = [
    'brightness',
    'color_temp',
    'color_temp_kelvin',
    'hs_color',
    'rgb_color',
    'rgbww_color',
    'xy_color',
    'effect',
  ];
  return Object.fromEntries(
    keys.flatMap((key) => (attributes[key] === undefined ? [] : [[key, attributes[key]]])),
  );
}

function entityIds(target: Readonly<Record<string, unknown>> | undefined): readonly string[] {
  const value = target?.entity_id;
  if (typeof value === 'string') return [value];
  return Array.isArray(value) && value.every((item) => typeof item === 'string') ? value : [];
}
