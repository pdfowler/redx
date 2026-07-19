import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

import type { PolicySnapshot } from '@redxdev/presence-lighting';

export class SnapshotStore {
  constructor(private readonly path: string) {}

  async load(): Promise<PolicySnapshot | undefined> {
    try {
      return JSON.parse(await readFile(this.path, 'utf8')) as PolicySnapshot;
    } catch (error) {
      if (isMissingFile(error)) return undefined;
      throw error;
    }
  }

  async save(snapshot: PolicySnapshot): Promise<void> {
    const temporaryPath = `${this.path}.tmp`;
    await mkdir(dirname(this.path), { recursive: true });
    await writeFile(temporaryPath, `${JSON.stringify(snapshot)}\n`, 'utf8');
    await rename(temporaryPath, this.path);
  }
}

function isMissingFile(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
}
