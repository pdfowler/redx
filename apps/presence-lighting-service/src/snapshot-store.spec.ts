import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { SnapshotStore } from './snapshot-store.js';

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map(async (path) => rm(path, { recursive: true, force: true })),
  );
});

describe('SnapshotStore', () => {
  it('atomically writes and restores a policy snapshot in a missing nested directory', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'redx-presence-lighting-'));
    temporaryDirectories.push(directory);
    const path = join(directory, 'nested', 'policy.snapshot.json');
    const store = new SnapshotStore(path);
    const snapshot = {
      version: 1 as const,
      rooms: {
        kitchen: {
          phase: 'grace' as const,
          lastEventAt: 2_000,
          graceStartedAt: 2_000,
          commandSequence: 2,
        },
      },
    };

    await store.save(snapshot);

    await expect(store.load()).resolves.toEqual(snapshot);
    await expect(readFile(path, 'utf8')).resolves.toContain('"kitchen"');
  });
});
