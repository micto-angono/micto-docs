import fs from 'node:fs';
import path from 'node:path';
import pc from 'picocolors';
import { compileTexFile } from '../core/latex-runner.js';
import { findWorkspaceTexFiles } from '../core/linter.js';
import { findWorkspaceRoot, getKitRoot } from '../core/paths.js';

export interface BuildCommandOptions {
  all?: boolean;
  clean?: boolean;
  passes?: string;
  watch?: boolean;
}

async function compileOne(
  texFile: string,
  stylesDir: string,
  passes: number,
  clean: boolean
): Promise<boolean> {
  const relFile = path.relative(process.cwd(), texFile) || texFile;
  console.log(pc.bold(`Building ${relFile}...`));

  const result = await compileTexFile({
    texFile,
    stylesDir,
    passes,
    clean,
    onPass(pass, total) {
      console.log(pc.dim(`  [Pass ${pass}/${total}] pdflatex ${path.basename(texFile)}`));
    }
  });

  if (result.success) {
    const relPdf = path.relative(process.cwd(), result.pdfPath) || result.pdfPath;
    console.log(pc.green(`  Built successfully: ${relPdf}`));
    return true;
  }

  console.error(
    pc.red(`  pdfLaTeX failed on pass ${result.passesRun} for ${relFile}:`)
  );
  if (result.errorExcerpt) {
    console.error(pc.dim(result.errorExcerpt));
  }
  return false;
}

export async function runBuildCommand(
  fileArg: string | undefined,
  options: BuildCommandOptions
): Promise<void> {
  const workspaceRoot = findWorkspaceRoot();
  const stylesDir =
    workspaceRoot && fs.existsSync(path.join(workspaceRoot, 'styles'))
      ? path.join(workspaceRoot, 'styles')
      : path.join(getKitRoot(), 'styles');

  const passes = options.passes ? Number(options.passes) : 2;
  if (Number.isNaN(passes) || passes < 1 || passes > 5) {
    throw new Error(`Invalid --passes value: ${options.passes} (expected 1-5)`);
  }

  const clean = Boolean(options.clean);

  if (options.all || !fileArg) {
    if (!workspaceRoot) {
      throw new Error(
        'Provide a .tex file path or run "micto build --all" inside a MICTO workspace.'
      );
    }

    const files = await findWorkspaceTexFiles(workspaceRoot);
    if (files.length === 0) {
      console.log(pc.yellow('No .tex files found under docs/.'));
      return;
    }

    let failures = 0;
    for (const f of files) {
      const ok = await compileOne(f, stylesDir, passes, clean);
      if (!ok) failures++;
    }

    console.log('');
    if (failures > 0) {
      console.error(
        pc.red(`Build finished with ${failures} failure(s) out of ${files.length} document(s).`)
      );
      process.exitCode = 1;
    } else {
      console.log(pc.green(`All ${files.length} document(s) built cleanly.`));
    }
    return;
  }

  const targetFile = path.resolve(process.cwd(), fileArg);
  const ok = await compileOne(targetFile, stylesDir, passes, clean);
  if (!ok) {
    process.exitCode = 1;
  }

  if (options.watch) {
    console.log(pc.cyan(`\nWatching ${path.relative(process.cwd(), targetFile)} for changes (Ctrl+C to stop)...`));
    let timer: NodeJS.Timeout | null = null;
    let compiling = false;

    fs.watch(targetFile, () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(async () => {
        if (compiling) return;
        compiling = true;
        try {
          await compileOne(targetFile, stylesDir, passes, clean);
        } finally {
          compiling = false;
        }
      }, 250);
    });
  }
}
