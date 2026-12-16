import fs from 'node:fs';
import path from 'node:path';
import pc from 'picocolors';
import {
  exportPdfToDocx,
  type EditableDocxEngine
} from '../core/docx-exporter.js';
import { compileTexFile } from '../core/latex-runner.js';
import { findWorkspaceTexFiles } from '../core/linter.js';
import { convertTexToNativeDocx } from '../core/native-docx.js';
import { findWorkspaceRoot, getKitRoot } from '../core/paths.js';

export interface ExportCommandOptions {
  all?: boolean;
  output?: string;
  exact?: boolean;
  dpi?: string;
  engine?: string;
  build?: boolean;
  clean?: boolean;
}

const VALID_ENGINES: EditableDocxEngine[] = [
  'native',
  'auto',
  'word',
  'pdf2docx',
  'libreoffice'
];

function resolveWorkspaceDirs(targetFile: string): { stylesDir: string; assetsDir: string } {
  const workspaceRoot = findWorkspaceRoot(path.dirname(targetFile));
  const kitRoot = getKitRoot();
  const stylesDir =
    workspaceRoot && fs.existsSync(path.join(workspaceRoot, 'styles'))
      ? path.join(workspaceRoot, 'styles')
      : path.join(kitRoot, 'styles');
  const assetsDir =
    workspaceRoot && fs.existsSync(path.join(workspaceRoot, 'assets'))
      ? path.join(workspaceRoot, 'assets')
      : path.join(kitRoot, 'assets');
  return { stylesDir, assetsDir };
}

function defaultDocxPath(sourcePath: string, exact: boolean): string {
  const dir = path.dirname(sourcePath);
  const base = path.basename(sourcePath, path.extname(sourcePath));
  return path.join(dir, exact ? `${base}-exact.docx` : `${base}.docx`);
}

export async function runExportCommand(
  fileArg: string | undefined,
  options: ExportCommandOptions
): Promise<void> {
  const exact = Boolean(options.exact);
  const dpi = Number(options.dpi ?? 300);
  if (Number.isNaN(dpi) || dpi < 72 || dpi > 600) {
    throw new Error('--dpi must be a number between 72 and 600.');
  }

  const rawEngine = (options.engine ?? 'native').toLowerCase() as EditableDocxEngine;
  if (!VALID_ENGINES.includes(rawEngine)) {
    throw new Error(
      `Unknown --engine "${options.engine}". Valid options: ${VALID_ENGINES.join(', ')}`
    );
  }

  let targets: string[] = [];

  if (options.all) {
    const workspaceRoot = findWorkspaceRoot();
    if (!workspaceRoot) {
      throw new Error('No MICTO workspace found. Run inside a workspace or pass a file path.');
    }
    targets = await findWorkspaceTexFiles(workspaceRoot);
    if (targets.length === 0) {
      console.log(pc.yellow('No .tex files found under docs/.'));
      return;
    }
    if (options.output) {
      throw new Error('Cannot use --output together with --all.');
    }
  } else if (fileArg) {
    targets = [path.resolve(fileArg)];
  } else {
    const workspaceRoot = findWorkspaceRoot();
    if (workspaceRoot) {
      targets = await findWorkspaceTexFiles(workspaceRoot);
    }
    if (targets.length === 0) {
      throw new Error(
        'Provide a .tex or .pdf file to export (e.g. "micto export docs/my-doc/main.tex") or pass --all.'
      );
    }
  }

  let failures = 0;

  for (const target of targets) {
    const ext = path.extname(target).toLowerCase();
    const relTarget = path.relative(process.cwd(), target) || target;
    const { stylesDir, assetsDir } = resolveWorkspaceDirs(target);

    // Default path: direct .tex -> native editable Word (.docx)
    if (!exact && ext === '.tex' && (rawEngine === 'native' || rawEngine === 'auto')) {
      const outPath = options.output
        ? path.resolve(options.output)
        : defaultDocxPath(target, false);
      const relOut = path.relative(process.cwd(), outPath) || outPath;

      console.log(pc.bold(`Exporting ${relOut} [editable native Word]...`));
      try {
        const res = await convertTexToNativeDocx({
          texPath: target,
          outputPath: outPath,
          assetsDir,
          stylesDir
        });
        console.log(
          pc.green(`  [OK] ${relOut}`) +
            pc.dim(
              ` (native editable .docx | mode=${res.mode}, ${res.sections} section(s), ${res.tables} table(s), ${res.figures} figure(s))`
            )
        );
      } catch (err: unknown) {
        failures++;
        const message = err instanceof Error ? err.message : String(err);
        console.error(pc.red(`  [FAIL] ${message}`));
      }
      continue;
    }

    // PDF-backed modes: --exact OR explicit PDF converter engine (word, pdf2docx, libreoffice) OR .pdf input
    let pdfPath = target;

    if (ext === '.tex') {
      const candidatePdf = path.join(
        path.dirname(target),
        `${path.basename(target, ext)}.pdf`
      );
      const shouldBuild = options.build !== false || !fs.existsSync(candidatePdf);

      if (shouldBuild) {
        console.log(pc.bold(`Compiling ${relTarget} (2-pass pdfLaTeX)...`));
        const buildResult = await compileTexFile({
          texFile: target,
          stylesDir,
          passes: 2,
          clean: Boolean(options.clean)
        });

        if (!buildResult.success) {
          failures++;
          console.error(pc.red(`  [FAIL] LaTeX compilation failed for ${relTarget}:`));
          if (buildResult.errorExcerpt) {
            console.error(pc.dim(buildResult.errorExcerpt));
          }
          continue;
        }
        pdfPath = buildResult.pdfPath;
      } else {
        pdfPath = candidatePdf;
      }
    } else if (ext !== '.pdf') {
      failures++;
      console.error(
        pc.red(`  [FAIL] Unsupported file type "${ext}" for ${relTarget} (expected .tex or .pdf).`)
      );
      continue;
    }

    const outPath = options.output
      ? path.resolve(options.output)
      : defaultDocxPath(pdfPath, exact);
    const relOut = path.relative(process.cwd(), outPath) || outPath;

    const effectiveEngine: EditableDocxEngine =
      rawEngine === 'native' ? 'auto' : rawEngine;
    const modeLabel = exact ? `exact 1:1 (${dpi} DPI)` : `editable (${effectiveEngine})`;
    console.log(pc.bold(`Exporting ${relOut} [${modeLabel}]...`));
    if (
      !exact &&
      process.platform === 'win32' &&
      (effectiveEngine === 'auto' || effectiveEngine === 'word')
    ) {
      console.log(
        pc.dim(
          '  (First time only: if Microsoft Word shows a PDF conversion dialog, click OK and check "Don\'t show this message again".)'
        )
      );
    }

    try {
      const result = await exportPdfToDocx({
        pdfPath,
        outputPath: outPath,
        exact,
        dpi,
        engine: effectiveEngine
      });
      const pagesInfo = result.pageCount ? `, ${result.pageCount} page(s)` : '';
      console.log(
        pc.green(`  [OK] ${relOut}`) +
          pc.dim(` (${result.mode} via ${result.engineUsed}${pagesInfo})`)
      );
    } catch (err: unknown) {
      failures++;
      const message = err instanceof Error ? err.message : String(err);
      console.error(pc.red(`  [FAIL] ${message}`));
    }
  }

  if (failures > 0) {
    process.exit(1);
  }
}
