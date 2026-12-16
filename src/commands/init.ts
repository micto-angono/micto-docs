import path from 'node:path';
import * as p from '@clack/prompts';
import pc from 'picocolors';
import {
  loadKitManifest,
  resolveTemplates,
  type TemplateEntry
} from '../core/manifest.js';
import { slugify } from '../core/paths.js';
import { scaffoldWorkspace } from '../core/scaffold.js';

export interface InitCommandOptions {
  docs?: string;
  preset?: string;
  name?: string;
  office?: string;
  year?: string;
  letterhead?: boolean;
  agents?: boolean;
  signatoryName?: string;
  signatoryTitle?: string;
  yes?: boolean;
  force?: boolean;
}

function exitIfCancelled<T>(value: T | symbol): T {
  if (p.isCancel(value)) {
    p.cancel('Operation cancelled.');
    process.exit(0);
  }
  return value;
}

export async function runInitCommand(
  directoryArg: string | undefined,
  options: InitCommandOptions
): Promise<void> {
  const manifest = loadKitManifest();
  const isNonInteractive = Boolean(options.yes || options.docs || options.preset);

  if (!isNonInteractive) {
    p.intro(pc.bgBlue(pc.white(' MICTO Angono LGU — Document Workspace Generator ')));
  }

  // 1. Target directory & project name
  let targetDirInput = directoryArg;
  if (!targetDirInput) {
    if (isNonInteractive) {
      targetDirInput = 'micto-project';
    } else {
      targetDirInput = exitIfCancelled(
        await p.text({
          message: 'Project folder name or path:',
          placeholder: 'micto-2026-project',
          defaultValue: 'micto-2026-project',
          validate(value) {
            if (!value.trim()) return 'Please provide a folder name.';
            return undefined;
          }
        })
      );
    }
  }

  const targetDir = path.resolve(process.cwd(), targetDirInput);
  const defaultProjectName = options.name ?? path.basename(targetDir);

  let projectName = defaultProjectName;
  if (!isNonInteractive && !options.name) {
    projectName = exitIfCancelled(
      await p.text({
        message: 'Project display title (used in README & config):',
        defaultValue: defaultProjectName,
        placeholder: defaultProjectName
      })
    );
  }

  // 2. Select templates (via --docs, --preset, or interactive wizard)
  let selectedTemplates: TemplateEntry[] = [];

  if (options.docs) {
    const ids = options.docs.split(',').map((s) => s.trim()).filter(Boolean);
    selectedTemplates = resolveTemplates(manifest, ids);
  } else if (options.preset) {
    const preset = manifest.presets.find(
      (pr) => pr.id.toLowerCase() === options.preset?.trim().toLowerCase()
    );
    if (!preset) {
      const validPresets = manifest.presets.map((pr) => pr.id).join(', ');
      throw new Error(
        `Unknown preset "${options.preset}". Valid presets: ${validPresets}`
      );
    }
    selectedTemplates = resolveTemplates(manifest, preset.templates);
  } else if (isNonInteractive) {
    // --yes with no --docs or --preset defaults to full kit
    selectedTemplates = manifest.templates;
  } else {
    const selectionMode = exitIfCancelled(
      await p.select({
        message: 'How would you like to choose documents?',
        options: [
          {
            value: 'custom',
            label: 'Select specific documents',
            hint: 'Pick any combination from the 10 MICTO templates'
          },
          {
            value: 'preset',
            label: 'Use a workflow preset bundle',
            hint: 'Procurement, IT Ops, Executive, Planning, or Full Kit'
          }
        ]
      })
    );

    if (selectionMode === 'preset') {
      const presetId = exitIfCancelled(
        await p.select({
          message: 'Choose a preset bundle:',
          options: manifest.presets.map((pr) => ({
            value: pr.id,
            label: pr.label,
            hint: pr.description
          }))
        })
      );
      const chosen = manifest.presets.find((pr) => pr.id === presetId)!;
      selectedTemplates = resolveTemplates(manifest, chosen.templates);
    } else {
      const chosenIds = exitIfCancelled(
        await p.multiselect({
          message: 'Select the document templates to include (space to toggle, enter to confirm):',
          options: manifest.templates.map((t) => ({
            value: t.id,
            label: `[${t.number}] ${t.label} (${t.id})`,
            hint: t.description
          })),
          required: true
        })
      );
      selectedTemplates = resolveTemplates(manifest, chosenIds);
    }
  }

  // 3. Letterhead, AI skills, and optional default signatory
  let letterhead = options.letterhead ?? true;
  let includeAgents = options.agents ?? true;
  let signatoryName = options.signatoryName ?? '';
  let signatoryTitle = options.signatoryTitle ?? '';

  if (!isNonInteractive) {
    if (options.letterhead === undefined) {
      letterhead = exitIfCancelled(
        await p.confirm({
          message: 'Include digital MICTO Angono LGU letterhead & footer banners? (No = pre-printed paper mode)',
          initialValue: true
        })
      );
    }

    if (options.agents === undefined) {
      includeAgents = exitIfCancelled(
        await p.confirm({
          message: 'Include Antigravity AI rules (AGENTS.md) and 5 MICTO skills (.agents/skills/)?',
          initialValue: true
        })
      );
    }

    if (!options.signatoryName) {
      const configureSignatory = exitIfCancelled(
        await p.confirm({
          message: 'Pre-fill a default signatory name & title for generated documents?',
          initialValue: false
        })
      );

      if (configureSignatory) {
        signatoryName = exitIfCancelled(
          await p.text({
            message: 'Default signatory full name:',
            placeholder: 'e.g., ENGR. JUAN DELA CRUZ'
          })
        );
        signatoryTitle = exitIfCancelled(
          await p.text({
            message: 'Default signatory designation / title:',
            placeholder: 'e.g., Information Technology Officer / MICTO Head'
          })
        );
      }
    }
  }

  const parsedYear = options.year ? Number(options.year) : new Date().getFullYear();
  if (Number.isNaN(parsedYear) || parsedYear < 2000 || parsedYear > 2100) {
    throw new Error(`Invalid year: ${options.year}`);
  }

  const s = isNonInteractive ? null : p.spinner();
  s?.start('Scaffolding MICTO workspace...');

  const result = await scaffoldWorkspace({
    targetDir,
    projectName,
    templates: selectedTemplates,
    letterhead,
    includeAgents,
    signatory: { name: signatoryName, title: signatoryTitle },
    office: options.office ? slugify(options.office).toUpperCase() : undefined,
    year: parsedYear,
    force: options.force
  });

  s?.stop('MICTO workspace created.');

  const relDir = path.relative(process.cwd(), result.targetDir) || '.';
  const docLines = result.createdDocs
    .map(
      (d) =>
        `  ${pc.cyan(d.docCode)}  docs/${d.slug}/main.tex  ${pc.dim(`(${d.template.label})`)}`
    )
    .join('\n');

  const summary = [
    `${pc.bold('Location:')} ${result.targetDir}`,
    `${pc.bold('Templates copied:')} ${result.copiedTemplates.length} selected master template(s) in templates/`,
    `${pc.bold('Bundled assets:')} styles/micto-doc.sty, assets/header.png, assets/footer.png${includeAgents ? ', AGENTS.md, .agents/skills/' : ''}`,
    '',
    pc.bold('Scaffolded documents:'),
    docLines,
    '',
    pc.bold('Next steps:'),
    `  cd ${relDir}`,
    `  micto doctor`,
    `  micto build --all --clean`
  ].join('\n');

  if (!isNonInteractive) {
    p.note(summary, 'Workspace Ready');
    p.outro(pc.green('Done! Open this folder in Antigravity or edit docs/<slug>/main.tex.'));
  } else {
    console.log(summary);
  }
}
