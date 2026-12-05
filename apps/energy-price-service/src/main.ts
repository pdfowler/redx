import { readFile } from 'node:fs/promises';

import { parseConfig } from './config.js';
import { EnergyService } from './service.js';
const configPath = process.env.REDX_ENERGY_CONFIG;
const tokenPath = process.env.REDX_HA_TOKEN_FILE;
if (!configPath || !tokenPath)
  throw new Error('REDX_ENERGY_CONFIG and REDX_HA_TOKEN_FILE are required');
const config = parseConfig(JSON.parse(await readFile(configPath, 'utf8')));
const token = (await readFile(tokenPath, 'utf8')).trim();
const service = new EnergyService(config, token);
async function run(): Promise<void> {
  await service.cycle();
  setTimeout(() => {
    void run();
  }, config.pollSeconds * 1000);
}
void run();
