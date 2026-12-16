import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Resolves the root directory of the installed micto-docs package,
 * containing templates/, styles/, assets/, AGENTS.md, and .agents/.
 */
export function getKitRoot(): string {
  const candidates = [
    path.resolve(__dirname, '..'),
    path.resolve(__dirname, '..', '..'),
    process.cwd()
  ];

  for (const dir of candidates) {
    if (
      fs.existsSync(path.join(dir, 'templates', 'manifest.json')) &&
      fs.existsSync(path.join(dir, 'styles', 'micto-doc.sty'))
    ) {
      return dir;
    }
  }

  throw new Error(
    'Could not locate MICTO kit assets (templates/manifest.json and styles/micto-doc.sty). Reinstall micto-docs.'
  );
}

/**
 * Walks up from startDir to find the nearest MICTO document workspace root.
 */
export function findWorkspaceRoot(startDir: string = process.cwd()): string | null {
  let current = path.resolve(startDir);

  while (true) {
    if (
      fs.existsSync(path.join(current, 'micto.config.json')) ||
      (fs.existsSync(path.join(current, 'styles', 'micto-doc.sty')) &&
        fs.existsSync(path.join(current, 'assets', 'header.png')))
    ) {
      return current;
    }

    const parent = path.dirname(current);
    if (parent === current) {
      return null;
    }
    current = parent;
  }
}

export function slugify(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}
