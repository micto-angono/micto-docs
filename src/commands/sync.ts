import pc from 'picocolors';
import { findWorkspaceRoot } from '../core/paths.js';
import { syncWorkspace } from '../core/scaffold.js';

export interface SyncCommandOptions {
  agents?: boolean;
  templates?: boolean;
  dryRun?: boolean;
}

export async function runSyncCommand(options: SyncCommandOptions): Promise<void> {
  const workspaceRoot = findWorkspaceRoot();
  if (!workspaceRoot) {
    throw new Error(
      'No MICTO workspace found in current or parent directories. Run "micto sync" inside a generated workspace.'
    );
  }

  const result = await syncWorkspace({
    workspaceRoot,
    includeAgents: options.agents,
    syncTemplates: Boolean(options.templates),
    dryRun: Boolean(options.dryRun)
  });

  const prefix = options.dryRun ? pc.yellow('[DRY RUN] Would update') : pc.green('Synced');
  console.log(
    `${prefix} workspace (${pc.dim(`v${result.fromVersion} -> v${result.toVersion}`)}):`
  );
  for (const item of result.updatedItems) {
    console.log(`  - ${item}`);
  }
  console.log(pc.dim('\nYour docs/ folder was left untouched.'));
}
