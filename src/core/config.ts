import fs from 'node:fs/promises';
import path from 'node:path';

export interface SignatoryInfo {
  name: string;
  title: string;
}

export interface MictoConfig {
  kitVersion: string;
  projectName: string;
  office: string;
  year: number;
  letterhead: boolean;
  includeAgents: boolean;
  selectedTemplates: string[];
  defaultSignatory: SignatoryInfo;
  counters: Record<string, number>;
}

const CONFIG_FILENAME = 'micto.config.json';

export function getConfigPath(workspaceRoot: string): string {
  return path.join(workspaceRoot, CONFIG_FILENAME);
}

export async function readWorkspaceConfig(
  workspaceRoot: string
): Promise<MictoConfig | null> {
  const filePath = getConfigPath(workspaceRoot);
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw) as MictoConfig;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return null;
    }
    throw err;
  }
}

export async function writeWorkspaceConfig(
  workspaceRoot: string,
  config: MictoConfig
): Promise<void> {
  const filePath = getConfigPath(workspaceRoot);
  await fs.writeFile(filePath, `${JSON.stringify(config, null, 2)}\n`, 'utf8');
}

export function allocateControlCode(
  config: MictoConfig,
  codePrefix: string
): string {
  const prefix = codePrefix.toUpperCase();
  const next = (config.counters[prefix] ?? 0) + 1;
  config.counters[prefix] = next;
  const padded = String(next).padStart(3, '0');
  return `${config.office}-${prefix}-${config.year}-${padded}`;
}
