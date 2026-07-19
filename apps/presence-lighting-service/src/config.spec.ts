import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { loadConfig } from './config.js';

const temporaryDirectories: string[] = [];

afterEach(async () => {
  delete process.env.REDX_HA_TOKEN;
  delete process.env.REDX_HA_TOKEN_FILE;
  await Promise.all(
    temporaryDirectories.splice(0).map(async (path) => rm(path, { recursive: true, force: true })),
  );
});

describe('loadConfig', () => {
  it('reads a runtime-only HA token file when the config uses the environment token marker', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'redx-config-'));
    temporaryDirectories.push(directory);
    const tokenPath = join(directory, 'ha-token');
    const configPath = join(directory, 'config.json');
    await writeFile(tokenPath, 'file-token\n');
    await writeFile(
      configPath,
      JSON.stringify({
        listenPort: 8787,
        snapshotPath: join(directory, 'snapshot.json'),
        ha: {
          websocketUrl: 'ws://ha/api/websocket',
          token: '$ENV:REDX_HA_TOKEN',
          roomBindings: [],
          routes: {},
        },
        rooms: [],
      }),
    );
    process.env.REDX_HA_TOKEN_FILE = tokenPath;

    await expect(loadConfig(configPath)).resolves.toMatchObject({ ha: { token: 'file-token' } });
  });
});
