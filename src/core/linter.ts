import fsp from 'node:fs/promises';
import path from 'node:path';

export interface LintIssue {
  file: string;
  line: number;
  rule: 'guide-note' | 'tbd-marker' | 'placeholder' | 'missing-micto-doc';
  severity: 'error' | 'warning';
  message: string;
  snippet: string;
}

export interface LintFileResult {
  file: string;
  issues: LintIssue[];
}

function stripLatexComment(line: string): string {
  // Remove unescaped % comments
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '%' && (i === 0 || line[i - 1] !== '\\')) {
      return line.slice(0, i);
    }
  }
  return line;
}

function isLikelyLatexOptionalArg(line: string, bracketIndex: number): boolean {
  const before = line.slice(0, bracketIndex);

  // Preceded by a LaTeX macro like \usepackage[, \documentclass[, \item[, \includegraphics[
  if (/\\[a-zA-Z@]+\*?\s*$/.test(before)) {
    return true;
  }

  // Preceded by \begin{env}[ or \end{env}[ or closing brace of command arg like \begin{tabularx}{\textwidth}[
  if (/\\begin\{[^}]+\}(?:\{[^}]*\})*\s*$/.test(before)) {
    return true;
  }

  // Preceded by TikZ / pgf coordinate or key syntax like at ([yshift=-5mm]...) or draw[
  if (/\(\s*$/.test(before) || /\\(?:node|draw|path|fill|coordinate|scope)\s*$/.test(before)) {
    return true;
  }

  // Preceded by \\ (line break spacing like \\[4pt])
  if (/\\\\\s*$/.test(before)) {
    return true;
  }

  return false;
}

export async function lintTexFile(filePath: string): Promise<LintFileResult> {
  const resolved = path.resolve(filePath);
  const raw = await fsp.readFile(resolved, 'utf8');
  const lines = raw.split(/\r?\n/);
  const issues: LintIssue[] = [];

  let hasMictoDoc = false;

  for (let idx = 0; idx < lines.length; idx++) {
    const lineNum = idx + 1;
    const rawLine = lines[idx] ?? '';
    const code = stripLatexComment(rawLine);
    if (!code.trim()) continue;

    if (/\\usepackage(?:\[[^\]]*\])?\{micto-doc\}/.test(code)) {
      hasMictoDoc = true;
    }

    // 1. Guide notes: \note{...}
    if (/\\note\s*\{/.test(code)) {
      issues.push({
        file: resolved,
        line: lineNum,
        rule: 'guide-note',
        severity: 'error',
        message: 'Remove template guide note (\\note{...}) before finalizing.',
        snippet: code.trim().slice(0, 100)
      });
    }

    // 2. Explicit [TBD...] markers
    const tbdMatches = code.matchAll(/\[TBD[^\]]*\]/gi);
    for (const m of tbdMatches) {
      issues.push({
        file: resolved,
        line: lineNum,
        rule: 'tbd-marker',
        severity: 'error',
        message: `Unresolved TBD marker: ${m[0]}`,
        snippet: code.trim().slice(0, 100)
      });
    }

    // 3. Bracketed template placeholders (excluding LaTeX optional args and [TBD])
    const bracketMatches = code.matchAll(/\[([^\[\]]{2,140})\]/g);
    for (const m of bracketMatches) {
      const fullMatch = m[0];
      const inner = (m[1] ?? '').trim();
      const matchIndex = m.index ?? 0;

      if (/^TBD/i.test(inner)) continue; // already reported above
      if (isLikelyLatexOptionalArg(code, matchIndex)) continue;

      // Skip typical LaTeX key=value option lists like [left=1in, right=1in]
      if (/^[a-zA-Z0-9_.-]+\s*=/.test(inner)) continue;
      // Skip numeric citations like [1] or [1, 2]
      if (/^\d+(?:\s*[-,]\s*\d+)*$/.test(inner)) continue;

      // Flag clear placeholder patterns: contains space, slash, e.g., YYYY, 000, or ALL CAPS words
      const looksLikePlaceholder =
        /\s/.test(inner) ||
        /YYYY|MM|DD|000|TBD|Insert|Placeholder|e\.g\./i.test(inner) ||
        /^[A-Z][A-Z0-9\s/.-]{2,}$/.test(inner);

      if (looksLikePlaceholder) {
        issues.push({
          file: resolved,
          line: lineNum,
          rule: 'placeholder',
          severity: 'warning',
          message: `Possible unfilled placeholder: ${fullMatch}`,
          snippet: code.trim().slice(0, 100)
        });
      }
    }
  }

  if (!hasMictoDoc) {
    issues.push({
      file: resolved,
      line: 1,
      rule: 'missing-micto-doc',
      severity: 'warning',
      message: 'Document does not load \\usepackage[...]{micto-doc}.',
      snippet: ''
    });
  }

  return { file: resolved, issues };
}

export async function findWorkspaceTexFiles(workspaceRoot: string): Promise<string[]> {
  const docsDir = path.join(workspaceRoot, 'docs');
  const found: string[] = [];

  async function walk(dir: string): Promise<void> {
    let entries;
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath);
      } else if (entry.isFile() && entry.name.endsWith('.tex')) {
        found.push(fullPath);
      }
    }
  }

  await walk(docsDir);
  return found.sort();
}
