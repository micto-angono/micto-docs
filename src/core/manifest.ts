import fs from 'node:fs';
import path from 'node:path';
import { getKitRoot } from './paths.js';

export interface TemplateEntry {
  id: string;
  number: string;
  file: string;
  defaultSlug: string;
  label: string;
  description: string;
  codePrefix: string;
  mode: 'formal' | 'report' | 'letter' | 'compact';
  category: string;
}

export interface PresetEntry {
  id: string;
  label: string;
  description: string;
  templates: string[];
}

export interface KitManifest {
  version: string;
  agency: {
    shortName: string;
    fullName: string;
    lgu: string;
    address: string;
    email: string;
    website: string;
  };
  presets: PresetEntry[];
  templates: TemplateEntry[];
}

export function loadKitManifest(): KitManifest {
  const kitRoot = getKitRoot();
  const manifestPath = path.join(kitRoot, 'templates', 'manifest.json');
  const raw = fs.readFileSync(manifestPath, 'utf8');
  return JSON.parse(raw) as KitManifest;
}

export function loadPackageVersion(): string {
  const kitRoot = getKitRoot();
  const pkgPath = path.join(kitRoot, 'package.json');
  if (!fs.existsSync(pkgPath)) {
    return loadKitManifest().version;
  }
  const raw = fs.readFileSync(pkgPath, 'utf8');
  const parsed = JSON.parse(raw) as { version?: string };
  return parsed.version ?? '1.0.0';
}

export function findTemplateById(
  manifest: KitManifest,
  id: string
): TemplateEntry | undefined {
  const normalized = id.trim().toLowerCase();
  return manifest.templates.find(
    (t) =>
      t.id.toLowerCase() === normalized ||
      t.codePrefix.toLowerCase() === normalized ||
      t.number === normalized
  );
}

export function resolveTemplates(
  manifest: KitManifest,
  ids: string[]
): TemplateEntry[] {
  const uniqueIds = Array.from(new Set(ids.map((s) => s.trim().toLowerCase()).filter(Boolean)));
  const resolved: TemplateEntry[] = [];
  const invalid: string[] = [];

  for (const id of uniqueIds) {
    const match = findTemplateById(manifest, id);
    if (!match) {
      invalid.push(id);
    } else if (!resolved.some((r) => r.id === match.id)) {
      resolved.push(match);
    }
  }

  if (invalid.length > 0) {
    const validIds = manifest.templates.map((t) => t.id).join(', ');
    throw new Error(
      `Unknown template id(s): ${invalid.join(', ')}.\nValid template ids: ${validIds}`
    );
  }

  return resolved;
}
