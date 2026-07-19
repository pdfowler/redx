export type LightingIntentName = 'normal' | 'restore' | 'grace' | 'off';

export type RoomPolicyPhase = 'vacant' | 'occupied' | 'grace' | 'manual_hold';

export interface RoomLightingPolicyConfig {
  roomId: string;
  outputId: string;
  gracePeriodMs: number;
  /** How long a return may restore the pre-grace lighting state; zero disables restoration. */
  restorationWindowMs?: number;
  intents: readonly LightingIntentName[];
}

export interface RoomPolicyState {
  phase: RoomPolicyPhase;
  lastEventAt: number;
  graceStartedAt?: number;
  restorableUntilAt?: number;
  manualHoldAt?: number;
  commandSequence: number;
}

export interface PolicySnapshot {
  version: 1;
  rooms: Readonly<Record<string, RoomPolicyState>>;
}

export interface PresenceEvent {
  type: 'presence';
  roomId: string;
  occupied: boolean;
  at: number;
}

export interface ManualOverrideEvent {
  type: 'manual_override';
  roomId: string;
  at: number;
}

export interface TickEvent {
  type: 'tick';
  at: number;
}

export type RoomPolicyEvent = PresenceEvent | ManualOverrideEvent | TickEvent;

export interface LightingCommand {
  commandId: string;
  roomId: string;
  outputId: string;
  intent: LightingIntentName;
  causedBy: RoomPolicyEvent['type'];
  at: number;
}

export type CommandDelivery =
  | { outcome: 'succeeded'; commandId: string }
  | { outcome: 'failed'; commandId: string; error: string };

export interface DecisionTrace {
  roomId: string;
  at: number;
  event: RoomPolicyEvent['type'];
  previousPhase: RoomPolicyPhase;
  nextPhase: RoomPolicyPhase;
  reason: string;
  accepted: boolean;
  sequence: number;
  command?: LightingCommand;
}

export interface PolicyResult {
  trace: DecisionTrace;
  command?: LightingCommand;
}

export interface CommandDeliveryTrace {
  command: LightingCommand;
  delivery: CommandDelivery;
}

export interface LightingCommandSink {
  execute(command: LightingCommand): Promise<CommandDelivery>;
}
