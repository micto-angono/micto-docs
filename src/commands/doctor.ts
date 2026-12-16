import pc from 'picocolors';
import { runDoctorChecks } from '../core/latex-runner.js';
import { loadPackageVersion } from '../core/manifest.js';
import { findWorkspaceRoot, getKitRoot } from '../core/paths.js';

export async function runDoctorCommand(): Promise<void> {
  console.log(pc.bold(`MICTO Docs CLI v${loadPackageVersion()} — Environment Check\n`));
  console.log(`  Kit root       : ${pc.dim(getKitRoot())}`);
  console.log(`  Workspace root : ${pc.dim(findWorkspaceRoot() ?? '(not inside a workspace)')}\n`);

  const checks = await runDoctorChecks();
  let failed = 0;

  for (const check of checks) {
    const icon = check.ok
      ? pc.green('OK  ')
      : check.optional
        ? pc.yellow('OPT ')
        : pc.red('FAIL');
    console.log(`  ${icon} ${pc.bold(check.name)}: ${check.detail}`);
    if (!check.ok && !check.optional) failed++;
  }

  console.log('');
  if (failed > 0) {
    console.error(
      pc.red(`${failed} check(s) failed. Install MiKTeX (Windows) or TeX Live to compile PDFs.`)
    );
    process.exitCode = 1;
  } else {
    console.log(pc.green('Environment is ready to compile MICTO LaTeX documents.'));
  }
}
