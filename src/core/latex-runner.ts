import { spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { detectDocxTools } from './docx-exporter.js';

export interface CompileOptions {
  texFile: string;
  stylesDir: string;
  passes?: number;
  clean?: boolean;
  onPass?: (pass: number, total: number) => void;
}

export interface CompileResult {
  success: boolean;
  pdfPath: string;
  passesRun: number;
  errorExcerpt?: string;
}

const AUX_EXTENSIONS = [
  '.aux',
  '.log',
  '.out',
  '.toc',
  '.fls',
  '.fdb_latexmk',
  '.synctex.gz',
  '.bbl',
  '.blg',
  '.lof',
  '.lot',
  '.nav',
  '.snm',
  '.vrb'
];

function runProcess(
  command: string,
  args: string[],
  options: { cwd?: string; env?: NodeJS.ProcessEnv }
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true
    });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on('error', (err) => reject(err));
    child.on('close', (code) => {
      resolve({ code: code ?? 1, stdout, stderr });
    });
  });
}

function extractLatexError(logContent: string): string {
  const lines = logContent.split(/\r?\n/);
  const errorIndex = lines.findIndex((line) => line.startsWith('! '));
  if (errorIndex !== -1) {
    return lines
      .slice(Math.max(0, errorIndex - 2), Math.min(lines.length, errorIndex + 15))
      .join('\n');
  }
  return lines.slice(-30).join('\n');
}

export async function compileTexFile(
  options: CompileOptions
): Promise<CompileResult> {
  const resolvedTex = path.resolve(options.texFile);
  if (!fs.existsSync(resolvedTex)) {
    throw new Error(`TeX file not found: ${resolvedTex}`);
  }

  const texDir = path.dirname(resolvedTex);
  const texName = path.basename(resolvedTex);
  const baseName = path.basename(resolvedTex, path.extname(resolvedTex));
  const pdfPath = path.join(texDir, `${baseName}.pdf`);
  const passes = options.passes ?? 2;

  // Normalize slashes for TeX Live / MiKTeX compatibility and use platform delimiter
  const normalizedStyles = path.resolve(options.stylesDir).replace(/\\/g, '/');
  const prevTexInputs = process.env.TEXINPUTS ?? '';
  const texInputs = `${normalizedStyles}//${path.delimiter}${prevTexInputs}${path.delimiter}`;

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    TEXINPUTS: texInputs
  };

  for (let pass = 1; pass <= passes; pass++) {
    options.onPass?.(pass, passes);
    const result = await runProcess(
      'pdflatex',
      ['-interaction=nonstopmode', '-halt-on-error', texName],
      { cwd: texDir, env }
    );

    if (result.code !== 0) {
      const logPath = path.join(texDir, `${baseName}.log`);
      let excerpt = result.stderr || result.stdout;
      if (fs.existsSync(logPath)) {
        const logContent = await fsp.readFile(logPath, 'utf8');
        excerpt = extractLatexError(logContent);
      }
      return {
        success: false,
        pdfPath,
        passesRun: pass,
        errorExcerpt: excerpt
      };
    }
  }

  if (options.clean) {
    for (const ext of AUX_EXTENSIONS) {
      const target = path.join(texDir, `${baseName}${ext}`);
      if (fs.existsSync(target)) {
        await fsp.unlink(target);
      }
    }
  }

  return {
    success: true,
    pdfPath,
    passesRun: passes
  };
}

export interface DoctorCheckResult {
  name: string;
  ok: boolean;
  optional?: boolean;
  detail: string;
}

const REQUIRED_PACKAGES = [
  'geometry.sty',
  'helvet.sty',
  'setspace.sty',
  'graphicx.sty',
  'xcolor.sty',
  'microtype.sty',
  'lastpage.sty',
  'tikz.sty',
  'tcolorbox.sty',
  'fancyhdr.sty',
  'tabularx.sty',
  'booktabs.sty',
  'hyperref.sty'
];

export async function runDoctorChecks(): Promise<DoctorCheckResult[]> {
  const results: DoctorCheckResult[] = [];

  // 1. Node version
  const nodeMajor = Number(process.versions.node.split('.')[0]);
  results.push({
    name: 'Node.js runtime',
    ok: nodeMajor >= 20,
    detail: `v${process.versions.node} (requires >=20)`
  });

  // 2. pdflatex
  try {
    const res = await runProcess('pdflatex', ['--version'], {});
    const firstLine = res.stdout.split(/\r?\n/)[0]?.trim() ?? 'installed';
    results.push({
      name: 'pdfLaTeX compiler',
      ok: res.code === 0,
      detail: firstLine
    });
  } catch {
    results.push({
      name: 'pdfLaTeX compiler',
      ok: false,
      detail: 'pdflatex not found in PATH (install MiKTeX or TeX Live)'
    });
  }

  // 3. kpsewhich + required LaTeX packages
  try {
    const kpCheck = await runProcess('kpsewhich', ['--version'], {});
    if (kpCheck.code !== 0) {
      results.push({
        name: 'LaTeX package check (kpsewhich)',
        ok: false,
        detail: 'kpsewhich returned non-zero exit code'
      });
    } else {
      const missing: string[] = [];
      for (const pkg of REQUIRED_PACKAGES) {
        const pkgRes = await runProcess('kpsewhich', [pkg], {});
        if (pkgRes.code !== 0 || pkgRes.stdout.trim() === '') {
          missing.push(pkg);
        }
      }
      results.push({
        name: 'Required LaTeX packages',
        ok: missing.length === 0,
        detail:
          missing.length === 0
            ? `All ${REQUIRED_PACKAGES.length} required packages found`
            : `Missing: ${missing.join(', ')}`
      });
    }
  } catch {
    results.push({
      name: 'LaTeX package check (kpsewhich)',
      ok: false,
      detail: 'kpsewhich not found (cannot verify TeX packages automatically)'
    });
  }

  // 4. Optional Word (.docx) export tools
  const docxTools = await detectDocxTools();
  const editableEngines: string[] = [];
  if (docxTools.wordAvailable) editableEngines.push('Microsoft Word');
  if (docxTools.pdf2docxAvailable) editableEngines.push('pdf2docx');
  if (docxTools.libreOfficeCommand) editableEngines.push(docxTools.libreOfficeCommand);

  results.push({
    name: 'Word export (editable .docx)',
    ok: editableEngines.length > 0,
    optional: true,
    detail:
      editableEngines.length > 0
        ? `Available: ${editableEngines.join(', ')}`
        : 'None found (optional — install Microsoft Word, pdf2docx, or LibreOffice)'
  });

  const exactEngines: string[] = [];
  if (docxTools.pdftoppmAvailable) exactEngines.push('pdftoppm');
  if (docxTools.ghostscriptCommand) exactEngines.push(docxTools.ghostscriptCommand);

  results.push({
    name: 'Word export (--exact 1:1 .docx)',
    ok: exactEngines.length > 0,
    optional: true,
    detail:
      exactEngines.length > 0
        ? `Available: ${exactEngines.join(', ')}`
        : 'None found (optional — install TeX Live/Poppler pdftoppm or Ghostscript)'
  });

  return results;
}
