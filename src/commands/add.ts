import path from 'node:path';
import * as p from '@clack/prompts';
import pc from 'picocolors';
import { findTemplateById, loadKitManifest } from '../core/manifest.js';
import { findWorkspaceRoot } from '../core/paths.js';
import { addDocumentToWorkspace } from '../core/scaffold.js';

export interface AddCommandOptions {
  title?: string;
  letterhead?: boolean;
  force?: boolean;
}

export async function runAddCommand(
  templateArg: string | undefined,
  nameArg: string | undefined,
  options: AddCommandOptions
): Promise<void> {
  const workspaceRoot = findWorkspaceRoot();
  if (!workspaceRoot) {
    throw new Error(
      'No MICTO workspace found in current or parent directories. Run "micto init" first.'
    );
  }

  const manifest = loadKitManifest();
  let templateId = templateArg;
  let docName = nameArg;

  if (!templateId) {
    const picked = await p.select({
      message: 'Select document template type:',
      options: manifest.templates.map((t) => ({
        value: t.id,
        label: `[${t.number}] ${t.label} (${t.id})`,
        hint: t.description
      }))
    });
    if (p.isCancel(picked)) {
      p.cancel('Cancelled.');
      process.exit(0);
    }
    templateId = picked;
  }

  const template = findTemplateById(manifest, templateId);
  if (!template) {
    const valid = manifest.templates.map((t) => t.id).join(', ');
    throw new Error(`Unknown template "${templateId}". Valid ids: ${valid}`);
  }

  if (!docName) {
    const entered = await p.text({
      message: 'Document folder slug / name:',
      placeholder: template.defaultSlug,
      defaultValue: template.defaultSlug,
      validate(v) {
        if (!v.trim()) return 'Document name is required.';
        return undefined;
      }
    });
    if (p.isCancel(entered)) {
      p.cancel('Cancelled.');
      process.exit(0);
    }
    docName = entered;
  }

  const result = await addDocumentToWorkspace({
    workspaceRoot,
    template,
    name: docName,
    title: options.title,
    letterhead: options.letterhead,
    force: options.force
  });

  const relFile = path.relative(process.cwd(), result.filePath);
  console.log(pc.green(`Created ${relFile}`));
  console.log(`  Control Code : ${pc.cyan(result.docCode)}`);
  console.log(`  Template     : ${template.label} (${template.file})`);
  if (result.copiedMasterTemplate) {
    console.log(`  Added master : templates/${template.file}`);
  }
  console.log(`  Build with   : ${pc.dim(`micto build ${relFile} --clean`)}`);
}
