import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import {
  allocateControlCode,
  readWorkspaceConfig,
  writeWorkspaceConfig,
  type MictoConfig,
  type SignatoryInfo
} from './config.js';
import {
  loadKitManifest,
  loadPackageVersion,
  type KitManifest,
  type TemplateEntry
} from './manifest.js';
import { getKitRoot, slugify } from './paths.js';
import { patchTemplateTex } from './tex-patcher.js';

export interface ScaffoldWorkspaceOptions {
  targetDir: string;
  projectName: string;
  templates: TemplateEntry[];
  letterhead: boolean;
  includeAgents: boolean;
  signatory: SignatoryInfo;
  office?: string;
  year?: number;
  force?: boolean;
}

export interface ScaffoldWorkspaceResult {
  targetDir: string;
  createdDocs: Array<{ template: TemplateEntry; slug: string; docCode: string; filePath: string }>;
  copiedTemplates: string[];
  configPath: string;
}

const WORKSPACE_GITIGNORE = `# LaTeX build artifacts
*.aux
*.fdb_latexmk
*.fls
*.log
*.out
*.synctex.gz
*.toc
*.bbl
*.blg
*.lof
*.lot
*.nav
*.snm
*.vrb

# Rendered verification images
*_preview*.png
`;

async function copyDirectory(src: string, dest: string): Promise<void> {
  await fsp.mkdir(dest, { recursive: true });
  await fsp.cp(src, dest, { recursive: true, force: true });
}

function generateWorkspaceReadme(
  config: MictoConfig,
  createdDocs: ScaffoldWorkspaceResult['createdDocs'],
  manifest: KitManifest
): string {
  const docRows = createdDocs
    .map(
      (d) =>
        `| ${d.template.label} | \`${d.docCode}\` | \`docs/${d.slug}/main.tex\` | \`micto build docs/${d.slug}/main.tex --clean\` |`
    )
    .join('\n');

  const agentSection = config.includeAgents
    ? `\n## AI Agent Support (Antigravity)\n\nThis workspace includes \`AGENTS.md\` and all MICTO skills under \`.agents/skills/\` (auto-discovered when opened in Antigravity).\n`
    : '';

  return `# ${config.projectName}

Generated with **MICTO Angono LGU Documentation CLI** (\`micto-docs\` v${config.kitVersion}) for **${manifest.agency.fullName}**, ${manifest.agency.lgu}.

## Included Documents

| Document Type | Control Code | Source File | Build Command |
| :--- | :--- | :--- | :--- |
${docRows}

## Common Commands

\`\`\`powershell
# Add another document from any of the 10 official MICTO templates
micto add memo server-maintenance-advisory

# Check for leftover \\note{} or [TBD] placeholders before final export
micto lint --all

# Compile a single document (2-pass pdfLaTeX)
micto build docs/<slug>/main.tex --clean

# Compile all documents in docs/
micto build --all --clean

# Sync latest styles, letterhead assets, and AI skills from micto-docs
micto sync
\`\`\`
${agentSection}`;
}

export async function scaffoldWorkspace(
  options: ScaffoldWorkspaceOptions
): Promise<ScaffoldWorkspaceResult> {
  const kitRoot = getKitRoot();
  const manifest = loadKitManifest();
  const kitVersion = loadPackageVersion();
  const targetDir = path.resolve(options.targetDir);

  if (fs.existsSync(targetDir) && !options.force) {
    const existing = await fsp.readdir(targetDir);
    if (existing.length > 0) {
      throw new Error(
        `Target directory is not empty: ${targetDir} (use --force to overwrite)`
      );
    }
  }

  await fsp.mkdir(targetDir, { recursive: true });

  // 1. Copy shared kit assets & styles
  await copyDirectory(path.join(kitRoot, 'assets'), path.join(targetDir, 'assets'));
  await copyDirectory(path.join(kitRoot, 'styles'), path.join(targetDir, 'styles'));

  // 2. Copy AI agent rules & skills if enabled
  if (options.includeAgents) {
    await fsp.copyFile(
      path.join(kitRoot, 'kit', 'agents', 'AGENTS.md'),
      path.join(targetDir, 'AGENTS.md')
    );
    await copyDirectory(
      path.join(kitRoot, 'kit', 'agents', 'skills'),
      path.join(targetDir, '.agents', 'skills')
    );
  }

  // 3. Prepare workspace config
  const config: MictoConfig = {
    kitVersion,
    projectName: options.projectName,
    office: (options.office ?? manifest.agency.shortName).toUpperCase(),
    year: options.year ?? new Date().getFullYear(),
    letterhead: options.letterhead,
    includeAgents: options.includeAgents,
    selectedTemplates: options.templates.map((t) => t.id),
    defaultSignatory: options.signatory,
    counters: {}
  };

  // 4. Copy ONLY selected master templates into templates/ + filtered manifest.json
  const destTemplatesDir = path.join(targetDir, 'templates');
  await fsp.mkdir(destTemplatesDir, { recursive: true });
  const copiedTemplates: string[] = [];

  for (const tmpl of options.templates) {
    const srcFile = path.join(kitRoot, 'templates', tmpl.file);
    const destFile = path.join(destTemplatesDir, tmpl.file);
    await fsp.copyFile(srcFile, destFile);
    copiedTemplates.push(tmpl.file);
  }

  const filteredManifest: KitManifest = {
    ...manifest,
    version: kitVersion,
    templates: options.templates
  };
  await fsp.writeFile(
    path.join(destTemplatesDir, 'manifest.json'),
    `${JSON.stringify(filteredManifest, null, 2)}\n`,
    'utf8'
  );

  // 5. Scaffold starter docs into docs/<slug>/main.tex
  const docsDir = path.join(targetDir, 'docs');
  await fsp.mkdir(docsDir, { recursive: true });
  const createdDocs: ScaffoldWorkspaceResult['createdDocs'] = [];

  for (const tmpl of options.templates) {
    const slug = tmpl.defaultSlug;
    const docCode = allocateControlCode(config, tmpl.codePrefix);
    const rawTex = await fsp.readFile(
      path.join(kitRoot, 'templates', tmpl.file),
      'utf8'
    );
    const patchedTex = patchTemplateTex(rawTex, {
      template: tmpl,
      docCode,
      letterhead: config.letterhead,
      signatory: config.defaultSignatory
    });

    const docFolder = path.join(docsDir, slug);
    await fsp.mkdir(docFolder, { recursive: true });
    const mainTexPath = path.join(docFolder, 'main.tex');
    await fsp.writeFile(mainTexPath, patchedTex, 'utf8');

    createdDocs.push({
      template: tmpl,
      slug,
      docCode,
      filePath: mainTexPath
    });
  }

  // 6. Write .gitignore, micto.config.json, and tailored README.md
  await fsp.writeFile(
    path.join(targetDir, '.gitignore'),
    WORKSPACE_GITIGNORE,
    'utf8'
  );
  await writeWorkspaceConfig(targetDir, config);
  await fsp.writeFile(
    path.join(targetDir, 'README.md'),
    generateWorkspaceReadme(config, createdDocs, manifest),
    'utf8'
  );

  return {
    targetDir,
    createdDocs,
    copiedTemplates,
    configPath: path.join(targetDir, 'micto.config.json')
  };
}

export interface AddDocumentOptions {
  workspaceRoot: string;
  template: TemplateEntry;
  name: string;
  title?: string;
  letterhead?: boolean;
  force?: boolean;
}

export interface AddDocumentResult {
  slug: string;
  docCode: string;
  filePath: string;
  copiedMasterTemplate: boolean;
}

export async function addDocumentToWorkspace(
  options: AddDocumentOptions
): Promise<AddDocumentResult> {
  const kitRoot = getKitRoot();
  const manifest = loadKitManifest();
  const kitVersion = loadPackageVersion();
  const slug = slugify(options.name);

  if (!slug) {
    throw new Error('Document name produced an empty slug. Provide alphanumeric characters.');
  }

  const destDir = path.join(options.workspaceRoot, 'docs', slug);
  const destFile = path.join(destDir, 'main.tex');

  if (fs.existsSync(destFile) && !options.force) {
    throw new Error(`Document already exists: ${destFile} (use --force to overwrite)`);
  }

  let config = await readWorkspaceConfig(options.workspaceRoot);
  if (!config) {
    config = {
      kitVersion,
      projectName: path.basename(options.workspaceRoot),
      office: manifest.agency.shortName,
      year: new Date().getFullYear(),
      letterhead: true,
      includeAgents: fs.existsSync(path.join(options.workspaceRoot, '.agents')),
      selectedTemplates: [],
      defaultSignatory: { name: '', title: '' },
      counters: {}
    };
  }

  const docCode = allocateControlCode(config, options.template.codePrefix);
  const effectiveLetterhead = options.letterhead ?? config.letterhead;

  // Prefer workspace template if present, otherwise use bundled kit master template
  const localTemplatePath = path.join(
    options.workspaceRoot,
    'templates',
    options.template.file
  );
  const kitTemplatePath = path.join(kitRoot, 'templates', options.template.file);
  const sourcePath = fs.existsSync(localTemplatePath)
    ? localTemplatePath
    : kitTemplatePath;

  const rawTex = await fsp.readFile(sourcePath, 'utf8');
  const patchedTex = patchTemplateTex(rawTex, {
    template: options.template,
    docCode,
    letterhead: effectiveLetterhead,
    title: options.title,
    signatory: config.defaultSignatory
  });

  await fsp.mkdir(destDir, { recursive: true });
  await fsp.writeFile(destFile, patchedTex, 'utf8');

  // Ensure the master template is also copied to workspace templates/ for reference
  let copiedMasterTemplate = false;
  if (!fs.existsSync(localTemplatePath) && fs.existsSync(kitTemplatePath)) {
    await fsp.mkdir(path.dirname(localTemplatePath), { recursive: true });
    await fsp.copyFile(kitTemplatePath, localTemplatePath);
    copiedMasterTemplate = true;
  }

  if (!config.selectedTemplates.includes(options.template.id)) {
    config.selectedTemplates.push(options.template.id);
  }
  await writeWorkspaceConfig(options.workspaceRoot, config);

  return {
    slug,
    docCode,
    filePath: destFile,
    copiedMasterTemplate
  };
}

export interface SyncWorkspaceOptions {
  workspaceRoot: string;
  includeAgents?: boolean;
  syncTemplates?: boolean;
  dryRun?: boolean;
}

export interface SyncWorkspaceResult {
  fromVersion: string;
  toVersion: string;
  updatedItems: string[];
}

export async function syncWorkspace(
  options: SyncWorkspaceOptions
): Promise<SyncWorkspaceResult> {
  const kitRoot = getKitRoot();
  const kitVersion = loadPackageVersion();
  const manifest = loadKitManifest();
  const config = await readWorkspaceConfig(options.workspaceRoot);

  const fromVersion = config?.kitVersion ?? 'unknown';
  const shouldSyncAgents =
    options.includeAgents ??
    config?.includeAgents ??
    fs.existsSync(path.join(options.workspaceRoot, '.agents'));

  const updatedItems: string[] = [];

  const actions: Array<{ label: string; run: () => Promise<void> }> = [
    {
      label: 'styles/micto-doc.sty',
      run: () =>
        copyDirectory(
          path.join(kitRoot, 'styles'),
          path.join(options.workspaceRoot, 'styles')
        )
    },
    {
      label: 'assets/ (header.png, footer.png)',
      run: () =>
        copyDirectory(
          path.join(kitRoot, 'assets'),
          path.join(options.workspaceRoot, 'assets')
        )
    }
  ];

  if (shouldSyncAgents) {
    actions.push(
      {
        label: 'AGENTS.md',
        run: () =>
          fsp.copyFile(
            path.join(kitRoot, 'kit', 'agents', 'AGENTS.md'),
            path.join(options.workspaceRoot, 'AGENTS.md')
          )
      },
      {
        label: '.agents/skills/',
        run: () =>
          copyDirectory(
            path.join(kitRoot, 'kit', 'agents', 'skills'),
            path.join(options.workspaceRoot, '.agents', 'skills')
          )
      }
    );
  }

  if (options.syncTemplates) {
    const selectedIds = config?.selectedTemplates ?? [];
    const templatesToSync =
      selectedIds.length > 0
        ? manifest.templates.filter((t) => selectedIds.includes(t.id))
        : [];
    for (const tmpl of templatesToSync) {
      actions.push({
        label: `templates/${tmpl.file}`,
        run: async () => {
          const destTemplates = path.join(options.workspaceRoot, 'templates');
          await fsp.mkdir(destTemplates, { recursive: true });
          await fsp.copyFile(
            path.join(kitRoot, 'templates', tmpl.file),
            path.join(destTemplates, tmpl.file)
          );
        }
      });
    }
  }

  for (const action of actions) {
    updatedItems.push(action.label);
    if (!options.dryRun) {
      await action.run();
    }
  }

  if (config && !options.dryRun) {
    config.kitVersion = kitVersion;
    config.includeAgents = shouldSyncAgents;
    await writeWorkspaceConfig(options.workspaceRoot, config);
  }

  return {
    fromVersion,
    toVersion: kitVersion,
    updatedItems
  };
}
