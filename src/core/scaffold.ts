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

const WORKSPACE_LATEXMKRC = `# MICTO Angono LGU — latexmk configuration
# Ensures 2+ pdfLaTeX passes for TikZ letterhead overlays, TOC, and Page X of Y.
$pdf_mode = 1;
$pdflatex = 'pdflatex -interaction=nonstopmode -synctex=1 %O %S';
$max_repeat = 5;
ensure_path('TEXINPUTS', './styles//', '../styles//', '../../styles//');
`;

const VSCODE_LATEX_SETTINGS: Record<string, unknown> = {
  'latex-workshop.latex.autoBuild.run': 'onSave',
  'latex-workshop.view.pdf.viewer': 'tab',
  'latex-workshop.latex.recipe.default': 'first',
  'latex-workshop.latex.recipes': [
    {
      name: 'pdflatex (2-pass MICTO)',
      tools: ['pdflatex-micto', 'pdflatex-micto']
    },
    {
      name: 'latexmk (MICTO)',
      tools: ['latexmk-micto']
    }
  ],
  'latex-workshop.latex.tools': [
    {
      name: 'pdflatex-micto',
      command: 'pdflatex',
      args: [
        '-synctex=1',
        '-interaction=nonstopmode',
        '-file-line-error',
        '%DOC%'
      ]
    },
    {
      name: 'latexmk-micto',
      command: 'latexmk',
      args: [
        '-synctex=1',
        '-interaction=nonstopmode',
        '-file-line-error',
        '-pdf',
        '%DOC%'
      ]
    }
  ]
};

async function writeEditorLatexConfig(targetDir: string): Promise<void> {
  await fsp.writeFile(
    path.join(targetDir, '.latexmkrc'),
    WORKSPACE_LATEXMKRC,
    'utf8'
  );

  const vscodeDir = path.join(targetDir, '.vscode');
  const settingsPath = path.join(vscodeDir, 'settings.json');
  await fsp.mkdir(vscodeDir, { recursive: true });

  let existing: Record<string, unknown> = {};
  if (fs.existsSync(settingsPath)) {
    try {
      const parsed = JSON.parse(await fsp.readFile(settingsPath, 'utf8'));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        existing = parsed as Record<string, unknown>;
      }
    } catch {
      // Preserve unreadable custom settings by falling back to fresh merge
    }
  }

  const merged = {
    ...existing,
    ...VSCODE_LATEX_SETTINGS
  };
  await fsp.writeFile(
    settingsPath,
    `${JSON.stringify(merged, null, 2)}\n`,
    'utf8'
  );
}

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

# Export to native editable Word (.docx with MICTO letterhead/footer, editable tables & text)
micto export docs/<slug>/main.tex

# Export to exact 1:1 pixel-identical Word (.docx, 300 DPI non-editable pages)
micto export docs/<slug>/main.tex --exact

# Sync latest styles, letterhead assets, editor preview config, and AI skills
micto sync
\`\`\`

## Live LaTeX Preview
Open any \`docs/<slug>/main.tex\` in VS Code / Antigravity with **LaTeX Workshop** — \`.vscode/settings.json\` and \`.latexmkrc\` are preconfigured for automatic 2-pass \`pdflatex\` builds (so TikZ letterhead overlays and \`Page X of Y\` render cleanly in the preview tab).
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

  // 4. Scaffold actual working docs into docs/<slug>/main.tex
  // When only 1 document is chosen, name its folder after the project slug instead of the generic template slug.
  const docsDir = path.join(targetDir, 'docs');
  await fsp.mkdir(docsDir, { recursive: true });
  const createdDocs: ScaffoldWorkspaceResult['createdDocs'] = [];
  const isSingleDoc = options.templates.length === 1;
  const projectSlug = slugify(path.basename(targetDir)) || slugify(options.projectName);

  for (const tmpl of options.templates) {
    const slug = isSingleDoc && projectSlug ? projectSlug : tmpl.defaultSlug;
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

  // 5. Write .gitignore, editor LaTeX preview configs (.latexmkrc & .vscode/settings.json), micto.config.json, and README.md
  await fsp.writeFile(
    path.join(targetDir, '.gitignore'),
    WORKSPACE_GITIGNORE,
    'utf8'
  );
  await writeEditorLatexConfig(targetDir);
  await writeWorkspaceConfig(targetDir, config);
  await fsp.writeFile(
    path.join(targetDir, 'README.md'),
    generateWorkspaceReadme(config, createdDocs, manifest),
    'utf8'
  );

  return {
    targetDir,
    createdDocs,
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

  // Read bundled master template directly from the installed CLI kit
  const kitTemplatePath = path.join(kitRoot, 'templates', options.template.file);
  const rawTex = await fsp.readFile(kitTemplatePath, 'utf8');
  const patchedTex = patchTemplateTex(rawTex, {
    template: options.template,
    docCode,
    letterhead: effectiveLetterhead,
    title: options.title,
    signatory: config.defaultSignatory
  });

  await fsp.mkdir(destDir, { recursive: true });
  await fsp.writeFile(destFile, patchedTex, 'utf8');

  if (!config.selectedTemplates.includes(options.template.id)) {
    config.selectedTemplates.push(options.template.id);
  }
  await writeWorkspaceConfig(options.workspaceRoot, config);

  return {
    slug,
    docCode,
    filePath: destFile
  };
}

export interface SyncWorkspaceOptions {
  workspaceRoot: string;
  includeAgents?: boolean;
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
    },
    {
      label: '.latexmkrc & .vscode/settings.json (LaTeX Preview)',
      run: () => writeEditorLatexConfig(options.workspaceRoot)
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
