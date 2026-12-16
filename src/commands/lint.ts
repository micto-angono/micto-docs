import path from 'node:path';
import pc from 'picocolors';
import { findWorkspaceTexFiles, lintTexFile } from '../core/linter.js';
import { findWorkspaceRoot } from '../core/paths.js';

export interface LintCommandOptions {
  all?: boolean;
  strict?: boolean;
}

export async function runLintCommand(
  fileArg: string | undefined,
  options: LintCommandOptions
): Promise<void> {
  const targets: string[] = [];

  if (fileArg && !options.all) {
    targets.push(path.resolve(process.cwd(), fileArg));
  } else {
    const workspaceRoot = findWorkspaceRoot();
    if (!workspaceRoot) {
      throw new Error(
        'Provide a .tex file path or run "micto lint --all" inside a MICTO workspace.'
      );
    }
    targets.push(...(await findWorkspaceTexFiles(workspaceRoot)));
  }

  if (targets.length === 0) {
    console.log(pc.yellow('No .tex files found to lint.'));
    return;
  }

  let totalErrors = 0;
  let totalWarnings = 0;

  for (const file of targets) {
    const result = await lintTexFile(file);
    const rel = path.relative(process.cwd(), result.file) || result.file;

    if (result.issues.length === 0) {
      console.log(`${pc.green('PASS')} ${rel}`);
      continue;
    }

    const errors = result.issues.filter((i) => i.severity === 'error');
    const warnings = result.issues.filter((i) => i.severity === 'warning');
    totalErrors += errors.length;
    totalWarnings += warnings.length;

    const badge = errors.length > 0 ? pc.red('FAIL') : pc.yellow('WARN');
    console.log(`${badge} ${rel} (${errors.length} error(s), ${warnings.length} warning(s))`);

    for (const issue of result.issues) {
      const label =
        issue.severity === 'error' ? pc.red('error') : pc.yellow('warn ');
      console.log(
        `  ${pc.dim(`L${String(issue.line).padStart(3, ' ')}`)} ${label} [${issue.rule}] ${issue.message}`
      );
    }
  }

  console.log('');
  if (totalErrors === 0 && totalWarnings === 0) {
    console.log(pc.green(`Checked ${targets.length} file(s): ready for final build.`));
  } else {
    console.log(
      `Summary: ${pc.red(`${totalErrors} error(s)`)}, ${pc.yellow(`${totalWarnings} warning(s)`)} across ${targets.length} file(s).`
    );
    if (totalErrors > 0 || (options.strict && totalWarnings > 0)) {
      process.exitCode = 1;
    }
  }
}
