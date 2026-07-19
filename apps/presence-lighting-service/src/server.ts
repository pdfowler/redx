import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { createServer } from 'node:http';

import type { PolicySnapshot, RoomLightingPolicyRuntime } from '@redxdev/presence-lighting';

import type { SnapshotStore } from './snapshot-store.js';

export function createPresenceLightingServer(
  runtime: RoomLightingPolicyRuntime,
  snapshot: () => PolicySnapshot,
  store: SnapshotStore,
): Server {
  return createServer((request, response) => {
    void handleRequest(request, response, runtime, snapshot, store);
  });
}

async function handleRequest(
  request: IncomingMessage,
  response: ServerResponse,
  runtime: RoomLightingPolicyRuntime,
  snapshot: () => PolicySnapshot,
  store: SnapshotStore,
): Promise<void> {
  try {
    if (request.method === 'GET' && request.url === '/health') {
      respond(response, 200, { status: 'ok' });
      return;
    }
    if (request.method !== 'POST') {
      respond(response, 404, { error: 'not_found' });
      return;
    }
    const payload = await readJson(request);
    const event = toEvent(request.url, payload);
    const outcome = await runtime.process(event);
    await store.save(snapshot());
    respond(response, 200, outcome);
  } catch (error) {
    respond(response, 400, { error: error instanceof Error ? error.message : String(error) });
  }
}

async function readJson(request: IncomingMessage): Promise<unknown> {
  let body = '';
  for await (const chunk of request) body += String(chunk);
  return JSON.parse(body);
}

function toEvent(
  path: string | undefined,
  payload: unknown,
):
  | { type: 'tick'; at: number }
  | { type: 'presence'; roomId: string; occupied: boolean; at: number }
  | { type: 'manual_override'; roomId: string; at: number } {
  if (typeof payload !== 'object' || payload === null) throw new Error('JSON object body required');
  const value = payload as Record<string, unknown>;
  if (!Number.isSafeInteger(value.at) || (value.at as number) < 0)
    throw new Error('non-negative integer at is required');
  if (path === '/events/tick') return { type: 'tick' as const, at: value.at as number };
  if (typeof value.roomId !== 'string') throw new Error('roomId is required');
  if (path === '/events/presence') {
    if (typeof value.occupied !== 'boolean') throw new Error('occupied boolean is required');
    return {
      type: 'presence' as const,
      roomId: value.roomId,
      occupied: value.occupied,
      at: value.at as number,
    };
  }
  if (path === '/events/manual-override')
    return { type: 'manual_override' as const, roomId: value.roomId, at: value.at as number };
  throw new Error('unknown event endpoint');
}

function respond(response: ServerResponse, status: number, payload: unknown): void {
  response.writeHead(status, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(payload));
}
