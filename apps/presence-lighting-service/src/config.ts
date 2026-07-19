import { readFile } from 'node:fs/promises';

import type { HaLightingRoutes, HaWebSocketRoomBinding } from '@redxdev/ha';
import type { RoomLightingPolicyConfig } from '@redxdev/presence-lighting';

export interface PresenceLightingServiceConfig {
  listenPort: number;
  snapshotPath: string;
  ha: {
    websocketUrl: string;
    token: string;
    routes: HaLightingRoutes;
    roomBindings: readonly HaWebSocketRoomBinding[];
  };
  rooms: RoomLightingPolicyConfig[];
}

export async function loadConfig(path: string): Promise<PresenceLightingServiceConfig> {
  const parsed: unknown = JSON.parse(await readFile(path, 'utf8'));
  await resolveHaTokenEnvironmentReference(parsed);
  if (!isConfig(parsed)) throw new Error(`Invalid presence-lighting configuration: ${path}`);
  return parsed;
}

/** Allows a checked-in configuration to refer to, but never contain, an HA token. */
async function resolveHaTokenEnvironmentReference(value: unknown): Promise<void> {
  if (typeof value !== 'object' || value === null) return;
  const config = value as { ha?: { token?: unknown } };
  if (config.ha?.token !== '$ENV:REDX_HA_TOKEN') return;
  const token = process.env.REDX_HA_TOKEN ?? (await readRuntimeTokenFile());
  if (token === undefined || token.trim() === '') {
    throw new Error('REDX_HA_TOKEN is required when ha.token is $ENV:REDX_HA_TOKEN');
  }
  config.ha.token = token;
}

async function readRuntimeTokenFile(): Promise<string | undefined> {
  const path = process.env.REDX_HA_TOKEN_FILE;
  if (path === undefined || path.trim() === '') return undefined;
  return (await readFile(path, 'utf8')).trim();
}

function isConfig(value: unknown): value is PresenceLightingServiceConfig {
  if (typeof value !== 'object' || value === null) return false;
  const config = value as Partial<PresenceLightingServiceConfig>;
  return (
    typeof config.listenPort === 'number' &&
    Number.isSafeInteger(config.listenPort) &&
    config.listenPort > 0 &&
    typeof config.snapshotPath === 'string' &&
    config.snapshotPath !== '' &&
    typeof config.ha === 'object' &&
    typeof config.ha.websocketUrl === 'string' &&
    config.ha.websocketUrl !== '' &&
    typeof config.ha.token === 'string' &&
    config.ha.token !== '' &&
    Array.isArray(config.ha.roomBindings) &&
    Array.isArray(config.rooms)
  );
}
