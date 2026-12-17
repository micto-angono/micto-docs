#!/usr/bin/env node

// src/cli.ts
import { Command } from "commander";
import pc9 from "picocolors";

// src/commands/add.ts
import path5 from "path";
import * as p from "@clack/prompts";
import pc from "picocolors";

// src/core/manifest.ts
import fs2 from "fs";
import path2 from "path";

// src/core/paths.ts
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
function getKitRoot() {
  const candidates = [
    path.resolve(__dirname, ".."),
    path.resolve(__dirname, "..", ".."),
    process.cwd()
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, "templates", "manifest.json")) && fs.existsSync(path.join(dir, "styles", "micto-doc.sty"))) {
      return dir;
    }
  }
  throw new Error(
    "Could not locate MICTO kit assets (templates/manifest.json and styles/micto-doc.sty). Reinstall micto-docs."
  );
}
function findWorkspaceRoot(startDir = process.cwd()) {
  let current = path.resolve(startDir);
  while (true) {
    if (fs.existsSync(path.join(current, "micto.config.json")) || fs.existsSync(path.join(current, "styles", "micto-doc.sty")) && fs.existsSync(path.join(current, "assets", "header.png"))) {
      return current;
    }
    const parent = path.dirname(current);
    if (parent === current) {
      return null;
    }
    current = parent;
  }
}
function slugify(input) {
  return input.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
}

// src/core/manifest.ts
function loadKitManifest() {
  const kitRoot = getKitRoot();
  const manifestPath = path2.join(kitRoot, "templates", "manifest.json");
  const raw = fs2.readFileSync(manifestPath, "utf8");
  return JSON.parse(raw);
}
function loadPackageVersion() {
  const kitRoot = getKitRoot();
  const pkgPath = path2.join(kitRoot, "package.json");
  if (!fs2.existsSync(pkgPath)) {
    return loadKitManifest().version;
  }
  const raw = fs2.readFileSync(pkgPath, "utf8");
  const parsed = JSON.parse(raw);
  return parsed.version ?? "1.0.0";
}
function findTemplateById(manifest, id) {
  const normalized = id.trim().toLowerCase();
  return manifest.templates.find(
    (t) => t.id.toLowerCase() === normalized || t.codePrefix.toLowerCase() === normalized || t.number === normalized
  );
}
function resolveTemplates(manifest, ids) {
  const uniqueIds = Array.from(new Set(ids.map((s) => s.trim().toLowerCase()).filter(Boolean)));
  const resolved = [];
  const invalid = [];
  for (const id of uniqueIds) {
    const match = findTemplateById(manifest, id);
    if (!match) {
      invalid.push(id);
    } else if (!resolved.some((r) => r.id === match.id)) {
      resolved.push(match);
    }
  }
  if (invalid.length > 0) {
    const validIds = manifest.templates.map((t) => t.id).join(", ");
    throw new Error(
      `Unknown template id(s): ${invalid.join(", ")}.
Valid template ids: ${validIds}`
    );
  }
  return resolved;
}

// src/core/scaffold.ts
import fs4 from "fs";
import fsp from "fs/promises";
import path4 from "path";

// src/core/config.ts
import fs3 from "fs/promises";
import path3 from "path";
var CONFIG_FILENAME = "micto.config.json";
function getConfigPath(workspaceRoot) {
  return path3.join(workspaceRoot, CONFIG_FILENAME);
}
async function readWorkspaceConfig(workspaceRoot) {
  const filePath = getConfigPath(workspaceRoot);
  try {
    const raw = await fs3.readFile(filePath, "utf8");
    return JSON.parse(raw);
  } catch (err) {
    if (err.code === "ENOENT") {
      return null;
    }
    throw err;
  }
}
async function writeWorkspaceConfig(workspaceRoot, config) {
  const filePath = getConfigPath(workspaceRoot);
  await fs3.writeFile(filePath, `${JSON.stringify(config, null, 2)}
`, "utf8");
}
function allocateControlCode(config, codePrefix) {
  const prefix = codePrefix.toUpperCase();
  const next = (config.counters[prefix] ?? 0) + 1;
  config.counters[prefix] = next;
  const padded = String(next).padStart(3, "0");
  return `${config.office}-${prefix}-${config.year}-${padded}`;
}

// src/core/tex-patcher.ts
var MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December"
];
function formatOfficialDate(date = /* @__PURE__ */ new Date()) {
  const day = String(date.getDate()).padStart(2, "0");
  const month = MONTHS[date.getMonth()] ?? "January";
  const year = date.getFullYear();
  return `${day} ${month} ${year}`;
}
function escapeLatexText(value) {
  return value.replace(/\\/g, "\\textbackslash{}").replace(/([&%$#_{}])/g, "\\$1").replace(/~/g, "\\textasciitilde{}").replace(/\^/g, "\\textasciicircum{}");
}
function patchTemplateTex(source, opts) {
  let content = source;
  if (!/\\input@path/.test(content)) {
    content = content.replace(
      /\\usepackage(?:\[[^\]]*\])?\{micto-doc\}/,
      (match) => `\\makeatletter\\def\\input@path{{../../styles/}{../styles/}{styles/}}\\makeatother
${match}`
    );
  }
  const defaultCodePattern = new RegExp(
    `MICTO-${opts.template.codePrefix}-\\d{4}-\\d{3}`,
    "g"
  );
  content = content.replace(defaultCodePattern, opts.docCode);
  const formattedDate = formatOfficialDate(opts.date);
  content = content.replace(/\[DD Month YYYY\]/g, formattedDate);
  if (opts.letterhead === false) {
    content = content.replace(
      /\\usepackage(?:\[([^\]]*)\])?\{micto-doc\}/,
      (_match, existingOpts) => {
        if (!existingOpts || existingOpts.trim() === "") {
          return "\\usepackage[noletterhead]{micto-doc}";
        }
        if (existingOpts.split(",").map((o) => o.trim()).includes("noletterhead")) {
          return `\\usepackage[${existingOpts}]{micto-doc}`;
        }
        return `\\usepackage[${existingOpts},noletterhead]{micto-doc}`;
      }
    );
  }
  if (opts.title && opts.title.trim().length > 0) {
    const safeTitle = escapeLatexText(opts.title.trim());
    content = content.replace(/pdftitle=\{[^}]*\}/, `pdftitle={${safeTitle}}`);
  }
  if (opts.signatory?.name && opts.signatory.name.trim().length > 0) {
    const safeName = escapeLatexText(opts.signatory.name.trim());
    content = content.replace(/\[FULL NAME OF SIGNATORY\]/g, safeName);
    content = content.replace(/\[FULL NAME OF MICTO HEAD \/ SIGNATORY\]/g, safeName);
  }
  if (opts.signatory?.title && opts.signatory.title.trim().length > 0) {
    const safeTitle = escapeLatexText(opts.signatory.title.trim());
    content = content.replace(
      /\[Position Title, e\.g\., Information Technology Officer \/ MICTO Head\]/g,
      safeTitle
    );
  }
  return content;
}

// src/core/scaffold.ts
var WORKSPACE_GITIGNORE = `# LaTeX build artifacts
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
var WORKSPACE_LATEXMKRC = `# MICTO Angono LGU \u2014 latexmk configuration
# Ensures 2+ pdfLaTeX passes for TikZ letterhead overlays, TOC, and Page X of Y.
$pdf_mode = 1;
$pdflatex = 'pdflatex -interaction=nonstopmode -synctex=1 %O %S';
$max_repeat = 5;
ensure_path('TEXINPUTS', './styles//', '../styles//', '../../styles//');
`;
var VSCODE_LATEX_SETTINGS = {
  "latex-workshop.latex.autoBuild.run": "onSave",
  "latex-workshop.view.pdf.viewer": "tab",
  "latex-workshop.latex.recipe.default": "first",
  "latex-workshop.latex.recipes": [
    {
      name: "pdflatex (2-pass MICTO)",
      tools: ["pdflatex-micto", "pdflatex-micto"]
    },
    {
      name: "latexmk (MICTO)",
      tools: ["latexmk-micto"]
    }
  ],
  "latex-workshop.latex.tools": [
    {
      name: "pdflatex-micto",
      command: "pdflatex",
      args: [
        "-synctex=1",
        "-interaction=nonstopmode",
        "-file-line-error",
        "%DOC%"
      ]
    },
    {
      name: "latexmk-micto",
      command: "latexmk",
      args: [
        "-synctex=1",
        "-interaction=nonstopmode",
        "-file-line-error",
        "-pdf",
        "%DOC%"
      ]
    }
  ]
};
async function writeEditorLatexConfig(targetDir) {
  await fsp.writeFile(
    path4.join(targetDir, ".latexmkrc"),
    WORKSPACE_LATEXMKRC,
    "utf8"
  );
  const vscodeDir = path4.join(targetDir, ".vscode");
  const settingsPath = path4.join(vscodeDir, "settings.json");
  await fsp.mkdir(vscodeDir, { recursive: true });
  let existing = {};
  if (fs4.existsSync(settingsPath)) {
    try {
      const parsed = JSON.parse(await fsp.readFile(settingsPath, "utf8"));
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        existing = parsed;
      }
    } catch {
    }
  }
  const merged = {
    ...existing,
    ...VSCODE_LATEX_SETTINGS
  };
  await fsp.writeFile(
    settingsPath,
    `${JSON.stringify(merged, null, 2)}
`,
    "utf8"
  );
}
async function copyDirectory(src, dest) {
  await fsp.mkdir(dest, { recursive: true });
  await fsp.cp(src, dest, { recursive: true, force: true });
}
function generateWorkspaceReadme(config, createdDocs, manifest) {
  const docRows = createdDocs.map(
    (d) => `| ${d.template.label} | \`${d.docCode}\` | \`docs/${d.slug}/main.tex\` | \`micto build docs/${d.slug}/main.tex --clean\` |`
  ).join("\n");
  const agentSection = config.includeAgents ? `
## AI Agent Support (Antigravity)

This workspace includes \`AGENTS.md\` and all MICTO skills under \`.agents/skills/\` (auto-discovered when opened in Antigravity).
` : "";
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

# Compile a single document (2-pass pdfLaTeX PDF + editable Word .docx)
micto build docs/<slug>/main.tex --clean

# Compile all documents in docs/ (PDF + editable .docx; add --no-docx for PDF only)
micto build --all --clean

# Export Word (.docx) standalone without re-running pdfLaTeX, or --exact 1:1 visual pages
micto export docs/<slug>/main.tex
micto export docs/<slug>/main.tex --exact

# Sync latest styles, letterhead assets, editor preview config, and AI skills
micto sync
\`\`\`

## Live LaTeX Preview
Open any \`docs/<slug>/main.tex\` in VS Code / Antigravity with **LaTeX Workshop** \u2014 \`.vscode/settings.json\` and \`.latexmkrc\` are preconfigured for automatic 2-pass \`pdflatex\` builds (so TikZ letterhead overlays and \`Page X of Y\` render cleanly in the preview tab).
${agentSection}`;
}
async function scaffoldWorkspace(options) {
  const kitRoot = getKitRoot();
  const manifest = loadKitManifest();
  const kitVersion = loadPackageVersion();
  const targetDir = path4.resolve(options.targetDir);
  if (fs4.existsSync(targetDir) && !options.force) {
    const existing = await fsp.readdir(targetDir);
    if (existing.length > 0) {
      throw new Error(
        `Target directory is not empty: ${targetDir} (use --force to overwrite)`
      );
    }
  }
  await fsp.mkdir(targetDir, { recursive: true });
  await copyDirectory(path4.join(kitRoot, "assets"), path4.join(targetDir, "assets"));
  await copyDirectory(path4.join(kitRoot, "styles"), path4.join(targetDir, "styles"));
  if (options.includeAgents) {
    await fsp.copyFile(
      path4.join(kitRoot, "kit", "agents", "AGENTS.md"),
      path4.join(targetDir, "AGENTS.md")
    );
    await copyDirectory(
      path4.join(kitRoot, "kit", "agents", "skills"),
      path4.join(targetDir, ".agents", "skills")
    );
  }
  const config = {
    kitVersion,
    projectName: options.projectName,
    office: (options.office ?? manifest.agency.shortName).toUpperCase(),
    year: options.year ?? (/* @__PURE__ */ new Date()).getFullYear(),
    letterhead: options.letterhead,
    includeAgents: options.includeAgents,
    selectedTemplates: options.templates.map((t) => t.id),
    defaultSignatory: options.signatory,
    counters: {}
  };
  const docsDir = path4.join(targetDir, "docs");
  await fsp.mkdir(docsDir, { recursive: true });
  const createdDocs = [];
  const isSingleDoc = options.templates.length === 1;
  const projectSlug = slugify(path4.basename(targetDir)) || slugify(options.projectName);
  for (const tmpl of options.templates) {
    const slug = isSingleDoc && projectSlug ? projectSlug : tmpl.defaultSlug;
    const docCode = allocateControlCode(config, tmpl.codePrefix);
    const rawTex = await fsp.readFile(
      path4.join(kitRoot, "templates", tmpl.file),
      "utf8"
    );
    const patchedTex = patchTemplateTex(rawTex, {
      template: tmpl,
      docCode,
      letterhead: config.letterhead,
      signatory: config.defaultSignatory
    });
    const docFolder = path4.join(docsDir, slug);
    await fsp.mkdir(docFolder, { recursive: true });
    const mainTexPath = path4.join(docFolder, "main.tex");
    await fsp.writeFile(mainTexPath, patchedTex, "utf8");
    createdDocs.push({
      template: tmpl,
      slug,
      docCode,
      filePath: mainTexPath
    });
  }
  await fsp.writeFile(
    path4.join(targetDir, ".gitignore"),
    WORKSPACE_GITIGNORE,
    "utf8"
  );
  await writeEditorLatexConfig(targetDir);
  await writeWorkspaceConfig(targetDir, config);
  await fsp.writeFile(
    path4.join(targetDir, "README.md"),
    generateWorkspaceReadme(config, createdDocs, manifest),
    "utf8"
  );
  return {
    targetDir,
    createdDocs,
    configPath: path4.join(targetDir, "micto.config.json")
  };
}
async function addDocumentToWorkspace(options) {
  const kitRoot = getKitRoot();
  const manifest = loadKitManifest();
  const kitVersion = loadPackageVersion();
  const slug = slugify(options.name);
  if (!slug) {
    throw new Error("Document name produced an empty slug. Provide alphanumeric characters.");
  }
  const destDir = path4.join(options.workspaceRoot, "docs", slug);
  const destFile = path4.join(destDir, "main.tex");
  if (fs4.existsSync(destFile) && !options.force) {
    throw new Error(`Document already exists: ${destFile} (use --force to overwrite)`);
  }
  let config = await readWorkspaceConfig(options.workspaceRoot);
  if (!config) {
    config = {
      kitVersion,
      projectName: path4.basename(options.workspaceRoot),
      office: manifest.agency.shortName,
      year: (/* @__PURE__ */ new Date()).getFullYear(),
      letterhead: true,
      includeAgents: fs4.existsSync(path4.join(options.workspaceRoot, ".agents")),
      selectedTemplates: [],
      defaultSignatory: { name: "", title: "" },
      counters: {}
    };
  }
  const docCode = allocateControlCode(config, options.template.codePrefix);
  const effectiveLetterhead = options.letterhead ?? config.letterhead;
  const kitTemplatePath = path4.join(kitRoot, "templates", options.template.file);
  const rawTex = await fsp.readFile(kitTemplatePath, "utf8");
  const patchedTex = patchTemplateTex(rawTex, {
    template: options.template,
    docCode,
    letterhead: effectiveLetterhead,
    title: options.title,
    signatory: config.defaultSignatory
  });
  await fsp.mkdir(destDir, { recursive: true });
  await fsp.writeFile(destFile, patchedTex, "utf8");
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
async function syncWorkspace(options) {
  const kitRoot = getKitRoot();
  const kitVersion = loadPackageVersion();
  const config = await readWorkspaceConfig(options.workspaceRoot);
  const fromVersion = config?.kitVersion ?? "unknown";
  const shouldSyncAgents = options.includeAgents ?? config?.includeAgents ?? fs4.existsSync(path4.join(options.workspaceRoot, ".agents"));
  const updatedItems = [];
  const actions = [
    {
      label: "styles/micto-doc.sty",
      run: () => copyDirectory(
        path4.join(kitRoot, "styles"),
        path4.join(options.workspaceRoot, "styles")
      )
    },
    {
      label: "assets/ (header.png, footer.png)",
      run: () => copyDirectory(
        path4.join(kitRoot, "assets"),
        path4.join(options.workspaceRoot, "assets")
      )
    },
    {
      label: ".latexmkrc & .vscode/settings.json (LaTeX Preview)",
      run: () => writeEditorLatexConfig(options.workspaceRoot)
    }
  ];
  if (shouldSyncAgents) {
    actions.push(
      {
        label: "AGENTS.md",
        run: () => fsp.copyFile(
          path4.join(kitRoot, "kit", "agents", "AGENTS.md"),
          path4.join(options.workspaceRoot, "AGENTS.md")
        )
      },
      {
        label: ".agents/skills/",
        run: () => copyDirectory(
          path4.join(kitRoot, "kit", "agents", "skills"),
          path4.join(options.workspaceRoot, ".agents", "skills")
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

// src/commands/add.ts
async function runAddCommand(templateArg, nameArg, options) {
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
      message: "Select document template type:",
      options: manifest.templates.map((t) => ({
        value: t.id,
        label: `[${t.number}] ${t.label} (${t.id})`,
        hint: t.description
      }))
    });
    if (p.isCancel(picked)) {
      p.cancel("Cancelled.");
      process.exit(0);
    }
    templateId = picked;
  }
  const template = findTemplateById(manifest, templateId);
  if (!template) {
    const valid = manifest.templates.map((t) => t.id).join(", ");
    throw new Error(`Unknown template "${templateId}". Valid ids: ${valid}`);
  }
  if (!docName) {
    const entered = await p.text({
      message: "Document folder slug / name:",
      placeholder: template.defaultSlug,
      defaultValue: template.defaultSlug,
      validate(v) {
        if (!v.trim()) return "Document name is required.";
        return void 0;
      }
    });
    if (p.isCancel(entered)) {
      p.cancel("Cancelled.");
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
  const relFile = path5.relative(process.cwd(), result.filePath);
  console.log(pc.green(`Created ${relFile}`));
  console.log(`  Control Code : ${pc.cyan(result.docCode)}`);
  console.log(`  Template     : ${template.label} (${template.id})`);
  console.log(`  Build with   : ${pc.dim(`micto build ${relFile} --clean`)}`);
}

// src/commands/build.ts
import fs8 from "fs";
import path10 from "path";
import pc2 from "picocolors";

// src/core/latex-runner.ts
import { spawn as spawn2 } from "child_process";
import fs6 from "fs";
import fsp3 from "fs/promises";
import path7 from "path";

// src/core/docx-exporter.ts
import { spawn } from "child_process";
import fs5 from "fs";
import fsp2 from "fs/promises";
import os from "os";
import path6 from "path";

// src/core/zip.ts
import zlib from "zlib";
var CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 3988292384 ^ c >>> 1 : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();
function crc32(buf) {
  let crc = 4294967295;
  for (let i = 0; i < buf.length; i++) {
    crc = (CRC32_TABLE[(crc ^ buf[i]) & 255] ^ crc >>> 8) >>> 0;
  }
  return (crc ^ 4294967295) >>> 0;
}
function createZipBuffer(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name.replace(/\\/g, "/"), "utf8");
    const rawData = entry.data;
    const method = entry.compress ? 8 : 0;
    const payload = entry.compress ? zlib.deflateRawSync(rawData) : rawData;
    const checksum = crc32(rawData);
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(67324752, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(2048, 6);
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(rawData.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);
    localParts.push(localHeader, nameBuf, payload);
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(33639248, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(2048, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(rawData.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);
    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }
  const centralSize = centralParts.reduce((sum, b) => sum + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(101010256, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

// src/core/docx-exporter.ts
function runCommand(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true
    });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const timer = options.timeoutMs && options.timeoutMs > 0 ? setTimeout(() => {
      timedOut = true;
      child.kill();
    }, options.timeoutMs) : null;
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", (err) => {
      if (timer) clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      if (timer) clearTimeout(timer);
      if (timedOut) {
        reject(
          new Error(
            `${command} timed out after ${Math.round((options.timeoutMs ?? 0) / 1e3)}s.`
          )
        );
        return;
      }
      resolve({ code: code ?? 1, stdout, stderr });
    });
  });
}
async function commandExists(command, args) {
  try {
    const res = await runCommand(command, args);
    return res.code === 0;
  } catch {
    return false;
  }
}
async function detectWindowsWord() {
  if (process.platform !== "win32") {
    return false;
  }
  try {
    const res = await runCommand("powershell.exe", [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      "if (Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\Winword.exe' -ErrorAction SilentlyContinue) { exit 0 } else { exit 1 }"
    ]);
    return res.code === 0;
  } catch {
    return false;
  }
}
async function detectDocxTools() {
  const [wordAvailable, pdftoppmAvailable, gsWin, gsUnix, pdf2docxAvailable, soffice, libreoffice] = await Promise.all([
    detectWindowsWord(),
    commandExists("pdftoppm", ["-v"]),
    process.platform === "win32" ? commandExists("gswin64c", ["--version"]) : Promise.resolve(false),
    commandExists("gs", ["--version"]),
    commandExists("pdf2docx", ["--help"]),
    commandExists("soffice", ["--version"]),
    commandExists("libreoffice", ["--version"])
  ]);
  return {
    wordAvailable,
    pdftoppmAvailable,
    ghostscriptCommand: gsWin ? "gswin64c" : gsUnix ? "gs" : null,
    pdf2docxAvailable,
    libreOfficeCommand: soffice ? "soffice" : libreoffice ? "libreoffice" : null
  };
}
function buildExactA4DocxBuffer(pagePngs) {
  const a4WidthTwips = 11906;
  const a4HeightTwips = 16838;
  const a4WidthEmu = 756e4;
  const a4HeightEmu = 10692e3;
  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;
  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;
  const docRelLines = pagePngs.map(
    (_buf, idx) => `  <Relationship Id="rId${idx + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/page-${idx + 1}.png"/>`
  ).join("\n");
  const docRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${docRelLines}
</Relationships>`;
  const pageParagraphs = pagePngs.map((_buf, idx) => {
    const pageNum = idx + 1;
    const pageBreakRun = pageNum < pagePngs.length ? `<w:r><w:br w:type="page"/></w:r>` : "";
    return `    <w:p>
      <w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/></w:pPr>
      <w:r>
        <w:drawing>
          <wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="${251658240 + pageNum}" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1">
            <wp:simplePos x="0" y="0"/>
            <wp:positionH relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionH>
            <wp:positionV relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionV>
            <wp:extent cx="${a4WidthEmu}" cy="${a4HeightEmu}"/>
            <wp:effectExtent l="0" t="0" r="0" b="0"/>
            <wp:wrapNone/>
            <wp:docPr id="${pageNum}" name="MICTO Page ${pageNum}"/>
            <wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>
            <a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
              <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
                <pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
                  <pic:nvPicPr>
                    <pic:cNvPr id="${pageNum}" name="page-${pageNum}.png"/>
                    <pic:cNvPicPr/>
                  </pic:nvPicPr>
                  <pic:blipFill>
                    <a:blip r:embed="rId${pageNum}"/>
                    <a:stretch><a:fillRect/></a:stretch>
                  </pic:blipFill>
                  <pic:spPr>
                    <a:xfrm><a:off x="0" y="0"/><a:ext cx="${a4WidthEmu}" cy="${a4HeightEmu}"/></a:xfrm>
                    <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
                  </pic:spPr>
                </pic:pic>
              </a:graphicData>
            </a:graphic>
          </wp:anchor>
        </w:drawing>
      </w:r>${pageBreakRun}
    </w:p>`;
  }).join("\n");
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">
  <w:body>
${pageParagraphs}
    <w:sectPr>
      <w:pgSz w:w="${a4WidthTwips}" w:h="${a4HeightTwips}"/>
      <w:pgMar w:top="0" w:right="0" w:bottom="0" w:left="0" w:header="0" w:footer="0" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;
  const entries = [
    { name: "[Content_Types].xml", data: Buffer.from(contentTypesXml, "utf8"), compress: true },
    { name: "_rels/.rels", data: Buffer.from(rootRelsXml, "utf8"), compress: true },
    { name: "word/document.xml", data: Buffer.from(documentXml, "utf8"), compress: true },
    { name: "word/_rels/document.xml.rels", data: Buffer.from(docRelsXml, "utf8"), compress: true }
  ];
  for (let i = 0; i < pagePngs.length; i++) {
    entries.push({
      name: `word/media/page-${i + 1}.png`,
      data: pagePngs[i],
      compress: false
      // PNGs are already compressed
    });
  }
  return createZipBuffer(entries);
}
async function renderPdfPagesToPng(pdfPath, dpi, tools) {
  const tempDir = await fsp2.mkdtemp(path6.join(os.tmpdir(), "micto-docx-exact-"));
  try {
    const prefix = path6.join(tempDir, "page");
    let engineUsed = "";
    if (tools.pdftoppmAvailable) {
      const res = await runCommand("pdftoppm", ["-png", "-r", String(dpi), pdfPath, prefix]);
      if (res.code !== 0) {
        throw new Error(`pdftoppm failed (exit ${res.code}): ${res.stderr || res.stdout}`);
      }
      engineUsed = `pdftoppm (${dpi} DPI)`;
    } else if (tools.ghostscriptCommand) {
      const res = await runCommand(tools.ghostscriptCommand, [
        "-dSAFER",
        "-dBATCH",
        "-dNOPAUSE",
        "-sDEVICE=png16m",
        `-r${dpi}`,
        `-sOutputFile=${prefix}-%03d.png`,
        pdfPath
      ]);
      if (res.code !== 0) {
        throw new Error(
          `${tools.ghostscriptCommand} failed (exit ${res.code}): ${res.stderr || res.stdout}`
        );
      }
      engineUsed = `${tools.ghostscriptCommand} (${dpi} DPI)`;
    } else {
      throw new Error(
        "Exact 1:1 .docx export requires pdftoppm (included with TeX Live / Poppler) or Ghostscript in PATH."
      );
    }
    const files = (await fsp2.readdir(tempDir)).filter((f) => f.endsWith(".png")).sort((a, b) => {
      const numA = Number(a.match(/(\d+)\.png$/)?.[1] ?? 0);
      const numB = Number(b.match(/(\d+)\.png$/)?.[1] ?? 0);
      return numA - numB;
    });
    if (files.length === 0) {
      throw new Error("PDF rasterizer produced no page PNGs.");
    }
    const pngBuffers = [];
    for (const file of files) {
      pngBuffers.push(await fsp2.readFile(path6.join(tempDir, file)));
    }
    return { pngBuffers, engineUsed };
  } finally {
    await fsp2.rm(tempDir, { recursive: true, force: true });
  }
}
async function convertViaMicrosoftWord(pdfPath, outputPath) {
  if (process.platform !== "win32") {
    throw new Error("Microsoft Word COM conversion is only available on Windows.");
  }
  const psScript = [
    "$ErrorActionPreference = 'Stop'",
    "$pdfPath = $env:MICTO_PDF_PATH",
    "$docxPath = $env:MICTO_DOCX_PATH",
    "$beforePids = @(Get-Process WINWORD -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Id)",
    "$word = $null",
    "$doc = $null",
    "try {",
    "  $word = New-Object -ComObject Word.Application",
    "  $word.Visible = $false",
    "  $word.DisplayAlerts = 0",
    "  $word.Options.ConfirmConversions = $false",
    "  $word.Options.DoNotPromptForConvert = $true",
    "  $word.AutomationSecurity = 3",
    "  $doc = $word.Documents.Open($pdfPath, $false, $true, $false)",
    "  $doc.SaveAs2([ref]$docxPath, [ref]16)",
    "} finally {",
    "  if ($doc -ne $null) {",
    "    try { $doc.Close($false) } catch {}",
    "    try { [System.Runtime.InteropServices.Marshal]::ReleaseComObject($doc) | Out-Null } catch {}",
    "  }",
    "  if ($word -ne $null) {",
    "    try { $word.Quit() } catch {}",
    "    try { [System.Runtime.InteropServices.Marshal]::ReleaseComObject($word) | Out-Null } catch {}",
    "  }",
    "  $afterProcs = @(Get-Process WINWORD -ErrorAction SilentlyContinue | Where-Object { $beforePids -notcontains $_.Id -and $_.MainWindowHandle -eq 0 })",
    "  foreach ($p in $afterProcs) {",
    "    try { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue } catch {}",
    "  }",
    "}"
  ].join("\n");
  let res;
  try {
    res = await runCommand(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", psScript],
      {
        timeoutMs: 9e4,
        env: {
          ...process.env,
          MICTO_PDF_PATH: path6.resolve(pdfPath),
          MICTO_DOCX_PATH: path6.resolve(outputPath)
        }
      }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Microsoft Word PDF-to-DOCX conversion timed out or failed (${msg}). If Microsoft Word prompted "Word will now convert your PDF...", click OK and check "Don't show this message again", or use "--exact" / "--engine pdf2docx" for fully headless conversion.`
    );
  }
  if (res.code !== 0 || !fs5.existsSync(outputPath)) {
    throw new Error(
      `Microsoft Word PDF-to-DOCX conversion failed: ${(res.stderr || res.stdout).trim() || `exit code ${res.code}`}`
    );
  }
}
async function convertViaPdf2Docx(pdfPath, outputPath) {
  const res = await runCommand("pdf2docx", ["convert", pdfPath, outputPath]);
  if (res.code !== 0 || !fs5.existsSync(outputPath)) {
    throw new Error(
      `pdf2docx conversion failed: ${(res.stderr || res.stdout).trim() || `exit code ${res.code}`}`
    );
  }
}
async function convertViaLibreOffice(command, pdfPath, outputPath) {
  const tempDir = await fsp2.mkdtemp(path6.join(os.tmpdir(), "micto-lo-docx-"));
  try {
    const res = await runCommand(command, [
      "--headless",
      "--infilter=writer_pdf_import",
      "--convert-to",
      "docx",
      "--outdir",
      tempDir,
      pdfPath
    ]);
    const generatedName = `${path6.basename(pdfPath, path6.extname(pdfPath))}.docx`;
    const generatedPath = path6.join(tempDir, generatedName);
    if (res.code !== 0 || !fs5.existsSync(generatedPath)) {
      throw new Error(
        `LibreOffice conversion failed: ${(res.stderr || res.stdout).trim() || `exit code ${res.code}`}`
      );
    }
    await fsp2.mkdir(path6.dirname(outputPath), { recursive: true });
    await fsp2.copyFile(generatedPath, outputPath);
  } finally {
    await fsp2.rm(tempDir, { recursive: true, force: true });
  }
}
async function exportPdfToDocx(options) {
  const resolvedPdf = path6.resolve(options.pdfPath);
  const resolvedOut = path6.resolve(options.outputPath);
  if (!fs5.existsSync(resolvedPdf)) {
    throw new Error(`PDF file not found: ${resolvedPdf}`);
  }
  await fsp2.mkdir(path6.dirname(resolvedOut), { recursive: true });
  const tools = await detectDocxTools();
  if (options.exact) {
    const dpi = options.dpi ?? 300;
    const { pngBuffers, engineUsed } = await renderPdfPagesToPng(resolvedPdf, dpi, tools);
    const docxBuffer = buildExactA4DocxBuffer(pngBuffers);
    await fsp2.writeFile(resolvedOut, docxBuffer);
    return {
      outputPath: resolvedOut,
      mode: "exact",
      engineUsed,
      pageCount: pngBuffers.length
    };
  }
  const engine = options.engine ?? "auto";
  if (engine === "word") {
    await convertViaMicrosoftWord(resolvedPdf, resolvedOut);
    return { outputPath: resolvedOut, mode: "editable", engineUsed: "Microsoft Word" };
  }
  if (engine === "pdf2docx") {
    await convertViaPdf2Docx(resolvedPdf, resolvedOut);
    return { outputPath: resolvedOut, mode: "editable", engineUsed: "pdf2docx" };
  }
  if (engine === "libreoffice") {
    const cmd = tools.libreOfficeCommand ?? "soffice";
    await convertViaLibreOffice(cmd, resolvedPdf, resolvedOut);
    return { outputPath: resolvedOut, mode: "editable", engineUsed: "LibreOffice" };
  }
  if (tools.wordAvailable) {
    await convertViaMicrosoftWord(resolvedPdf, resolvedOut);
    return { outputPath: resolvedOut, mode: "editable", engineUsed: "Microsoft Word" };
  }
  if (tools.pdf2docxAvailable) {
    await convertViaPdf2Docx(resolvedPdf, resolvedOut);
    return { outputPath: resolvedOut, mode: "editable", engineUsed: "pdf2docx" };
  }
  if (tools.libreOfficeCommand) {
    await convertViaLibreOffice(tools.libreOfficeCommand, resolvedPdf, resolvedOut);
    return { outputPath: resolvedOut, mode: "editable", engineUsed: "LibreOffice" };
  }
  throw new Error(
    "No editable PDF-to-DOCX converter found. Install Microsoft Word (Windows), pdf2docx (`pip install pdf2docx`), or LibreOffice \u2014 or use `--exact` for 1:1 visual Word pages."
  );
}

// src/core/latex-runner.ts
var AUX_EXTENSIONS = [
  ".aux",
  ".log",
  ".out",
  ".toc",
  ".fls",
  ".fdb_latexmk",
  ".synctex.gz",
  ".bbl",
  ".blg",
  ".lof",
  ".lot",
  ".nav",
  ".snm",
  ".vrb"
];
function runProcess(command, args, options) {
  return new Promise((resolve, reject) => {
    const child = spawn2(command, args, {
      cwd: options.cwd,
      env: options.env,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", (err) => reject(err));
    child.on("close", (code) => {
      resolve({ code: code ?? 1, stdout, stderr });
    });
  });
}
function extractLatexError(logContent) {
  const lines = logContent.split(/\r?\n/);
  const errorIndex = lines.findIndex((line) => line.startsWith("! "));
  if (errorIndex !== -1) {
    return lines.slice(Math.max(0, errorIndex - 2), Math.min(lines.length, errorIndex + 15)).join("\n");
  }
  return lines.slice(-30).join("\n");
}
async function compileTexFile(options) {
  const resolvedTex = path7.resolve(options.texFile);
  if (!fs6.existsSync(resolvedTex)) {
    throw new Error(`TeX file not found: ${resolvedTex}`);
  }
  const texDir = path7.dirname(resolvedTex);
  const texName = path7.basename(resolvedTex);
  const baseName = path7.basename(resolvedTex, path7.extname(resolvedTex));
  const pdfPath = path7.join(texDir, `${baseName}.pdf`);
  const passes = options.passes ?? 2;
  const normalizedStyles = path7.resolve(options.stylesDir).replace(/\\/g, "/");
  const prevTexInputs = process.env.TEXINPUTS ?? "";
  const texInputs = `${normalizedStyles}//${path7.delimiter}${prevTexInputs}${path7.delimiter}`;
  const env = {
    ...process.env,
    TEXINPUTS: texInputs
  };
  for (let pass = 1; pass <= passes; pass++) {
    options.onPass?.(pass, passes);
    const result = await runProcess(
      "pdflatex",
      ["-interaction=nonstopmode", "-halt-on-error", texName],
      { cwd: texDir, env }
    );
    if (result.code !== 0) {
      const logPath = path7.join(texDir, `${baseName}.log`);
      let excerpt = result.stderr || result.stdout;
      if (fs6.existsSync(logPath)) {
        const logContent = await fsp3.readFile(logPath, "utf8");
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
      const target = path7.join(texDir, `${baseName}${ext}`);
      if (fs6.existsSync(target)) {
        await fsp3.unlink(target);
      }
    }
  }
  return {
    success: true,
    pdfPath,
    passesRun: passes
  };
}
var REQUIRED_PACKAGES = [
  "geometry.sty",
  "helvet.sty",
  "setspace.sty",
  "graphicx.sty",
  "xcolor.sty",
  "microtype.sty",
  "lastpage.sty",
  "tikz.sty",
  "tcolorbox.sty",
  "fancyhdr.sty",
  "tabularx.sty",
  "booktabs.sty",
  "hyperref.sty"
];
async function runDoctorChecks() {
  const results = [];
  const nodeMajor = Number(process.versions.node.split(".")[0]);
  results.push({
    name: "Node.js runtime",
    ok: nodeMajor >= 20,
    detail: `v${process.versions.node} (requires >=20)`
  });
  try {
    const res = await runProcess("pdflatex", ["--version"], {});
    const firstLine = res.stdout.split(/\r?\n/)[0]?.trim() ?? "installed";
    results.push({
      name: "pdfLaTeX compiler",
      ok: res.code === 0,
      detail: firstLine
    });
  } catch {
    results.push({
      name: "pdfLaTeX compiler",
      ok: false,
      detail: "pdflatex not found in PATH (install MiKTeX or TeX Live)"
    });
  }
  try {
    const kpCheck = await runProcess("kpsewhich", ["--version"], {});
    if (kpCheck.code !== 0) {
      results.push({
        name: "LaTeX package check (kpsewhich)",
        ok: false,
        detail: "kpsewhich returned non-zero exit code"
      });
    } else {
      const missing = [];
      for (const pkg of REQUIRED_PACKAGES) {
        const pkgRes = await runProcess("kpsewhich", [pkg], {});
        if (pkgRes.code !== 0 || pkgRes.stdout.trim() === "") {
          missing.push(pkg);
        }
      }
      results.push({
        name: "Required LaTeX packages",
        ok: missing.length === 0,
        detail: missing.length === 0 ? `All ${REQUIRED_PACKAGES.length} required packages found` : `Missing: ${missing.join(", ")}`
      });
    }
  } catch {
    results.push({
      name: "LaTeX package check (kpsewhich)",
      ok: false,
      detail: "kpsewhich not found (cannot verify TeX packages automatically)"
    });
  }
  const docxTools = await detectDocxTools();
  const editableEngines = ["native (built-in)"];
  if (docxTools.wordAvailable) editableEngines.push("Microsoft Word");
  if (docxTools.pdf2docxAvailable) editableEngines.push("pdf2docx");
  if (docxTools.libreOfficeCommand) editableEngines.push(docxTools.libreOfficeCommand);
  results.push({
    name: "Word export (editable .docx)",
    ok: true,
    optional: true,
    detail: `Available: ${editableEngines.join(", ")}`
  });
  const exactEngines = [];
  if (docxTools.pdftoppmAvailable) exactEngines.push("pdftoppm");
  if (docxTools.ghostscriptCommand) exactEngines.push(docxTools.ghostscriptCommand);
  results.push({
    name: "Word export (--exact 1:1 .docx)",
    ok: exactEngines.length > 0,
    optional: true,
    detail: exactEngines.length > 0 ? `Available: ${exactEngines.join(", ")}` : "None found (optional \u2014 install TeX Live/Poppler pdftoppm or Ghostscript)"
  });
  return results;
}

// src/core/linter.ts
import fsp4 from "fs/promises";
import path8 from "path";
function stripLatexComment(line) {
  for (let i = 0; i < line.length; i++) {
    if (line[i] === "%" && (i === 0 || line[i - 1] !== "\\")) {
      return line.slice(0, i);
    }
  }
  return line;
}
function isLikelyLatexOptionalArg(line, bracketIndex) {
  const before = line.slice(0, bracketIndex);
  if (/\\[a-zA-Z@]+\*?\s*$/.test(before)) {
    return true;
  }
  if (/\\begin\{[^}]+\}(?:\{[^}]*\})*\s*$/.test(before)) {
    return true;
  }
  if (/\(\s*$/.test(before) || /\\(?:node|draw|path|fill|coordinate|scope)\s*$/.test(before)) {
    return true;
  }
  if (/\\\\\s*$/.test(before)) {
    return true;
  }
  return false;
}
async function lintTexFile(filePath) {
  const resolved = path8.resolve(filePath);
  const raw = await fsp4.readFile(resolved, "utf8");
  const lines = raw.split(/\r?\n/);
  const issues = [];
  let hasMictoDoc = false;
  for (let idx = 0; idx < lines.length; idx++) {
    const lineNum = idx + 1;
    const rawLine = lines[idx] ?? "";
    const code = stripLatexComment(rawLine);
    if (!code.trim()) continue;
    if (/\\usepackage(?:\[[^\]]*\])?\{micto-doc\}/.test(code)) {
      hasMictoDoc = true;
    }
    if (/\\note\s*\{/.test(code)) {
      issues.push({
        file: resolved,
        line: lineNum,
        rule: "guide-note",
        severity: "error",
        message: "Remove template guide note (\\note{...}) before finalizing.",
        snippet: code.trim().slice(0, 100)
      });
    }
    const tbdMatches = code.matchAll(/\[TBD[^\]]*\]/gi);
    for (const m of tbdMatches) {
      issues.push({
        file: resolved,
        line: lineNum,
        rule: "tbd-marker",
        severity: "error",
        message: `Unresolved TBD marker: ${m[0]}`,
        snippet: code.trim().slice(0, 100)
      });
    }
    const bracketMatches = code.matchAll(/\[([^\[\]]{2,140})\]/g);
    for (const m of bracketMatches) {
      const fullMatch = m[0];
      const inner = (m[1] ?? "").trim();
      const matchIndex = m.index ?? 0;
      if (/^TBD/i.test(inner)) continue;
      if (isLikelyLatexOptionalArg(code, matchIndex)) continue;
      if (/^[a-zA-Z0-9_.-]+\s*=/.test(inner)) continue;
      if (/^\d+(?:\s*[-,]\s*\d+)*$/.test(inner)) continue;
      const looksLikePlaceholder = /\s/.test(inner) || /YYYY|MM|DD|000|TBD|Insert|Placeholder|e\.g\./i.test(inner) || /^[A-Z][A-Z0-9\s/.-]{2,}$/.test(inner);
      if (looksLikePlaceholder) {
        issues.push({
          file: resolved,
          line: lineNum,
          rule: "placeholder",
          severity: "warning",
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
      rule: "missing-micto-doc",
      severity: "warning",
      message: "Document does not load \\usepackage[...]{micto-doc}.",
      snippet: ""
    });
  }
  return { file: resolved, issues };
}
async function findWorkspaceTexFiles(workspaceRoot) {
  const docsDir = path8.join(workspaceRoot, "docs");
  const found = [];
  async function walk(dir) {
    let entries;
    try {
      entries = await fsp4.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const fullPath = path8.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath);
      } else if (entry.isFile() && entry.name.endsWith(".tex")) {
        found.push(fullPath);
      }
    }
  }
  await walk(docsDir);
  return found.sort();
}

// src/core/native-docx.ts
import { spawn as spawn3 } from "child_process";
import fs7 from "fs";
import fsp5 from "fs/promises";
import os2 from "os";
import path9 from "path";
var COLORS = {
  MictoBlue: "3C54A5",
  MictoBlueDark: "273975",
  MictoTint: "EEF2FA",
  RuleGray: "94A3B8",
  TextMuted: "475569",
  CodeBg: "F5F6F8",
  AlertRed: "991B1B",
  AlertRedBg: "FEF2F2",
  WarnAmber: "92400E",
  WarnAmberBg: "FFFBEB",
  ZoneGray: "F8FAFC",
  OkGreen: "166534",
  OkGreenBg: "F0FDF4",
  black: "000000",
  white: "FFFFFF",
  gray: "64748B"
};
var FONT_SANS = "Arial";
var FONT_MONO = "Consolas";
var A4_WIDTH_TWIPS = 11906;
var A4_HEIGHT_TWIPS = 16838;
var A4_WIDTH_EMU = 756e4;
var A4_HEIGHT_EMU = 10692e3;
var BANNER_WIDTH_EMU = 7056e3;
var BANNER_MARGIN_EMU = 18e4;
var BANNER_X_EMU = Math.round((A4_WIDTH_EMU - BANNER_WIDTH_EMU) / 2);
function escapeXml(value) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function toRoman(num) {
  const pairs = [
    [1e3, "M"],
    [900, "CM"],
    [500, "D"],
    [400, "CD"],
    [100, "C"],
    [90, "XC"],
    [50, "L"],
    [40, "XL"],
    [10, "X"],
    [9, "IX"],
    [5, "V"],
    [4, "IV"],
    [1, "I"]
  ];
  let n = Math.max(1, num);
  let out = "";
  for (const [val, sym] of pairs) {
    while (n >= val) {
      out += sym;
      n -= val;
    }
  }
  return out;
}
function toAlpha(num) {
  let n = Math.max(1, num);
  let out = "";
  while (n > 0) {
    n--;
    out = String.fromCharCode(65 + n % 26) + out;
    n = Math.floor(n / 26);
  }
  return out;
}
function readImageDimensions(buf, ext) {
  if (ext === "png" && buf.length >= 24 && buf.readUInt32BE(0) === 2303741511) {
    return {
      width: buf.readUInt32BE(16),
      height: buf.readUInt32BE(20)
    };
  }
  if ((ext === "jpg" || ext === "jpeg") && buf.length > 4 && buf[0] === 255 && buf[1] === 216) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 255) break;
      const marker = buf[i + 1];
      const len = buf.readUInt16BE(i + 2);
      if (marker === 192 || marker === 194) {
        return {
          height: buf.readUInt16BE(i + 5),
          width: buf.readUInt16BE(i + 7)
        };
      }
      if (len < 2) break;
      i += 2 + len;
    }
  }
  return { width: 1200, height: 600 };
}
function resolveColor(name) {
  if (!name) return void 0;
  const trimmed = name.trim();
  if (COLORS[trimmed]) return COLORS[trimmed];
  if (/^[0-9A-Fa-f]{6}$/.test(trimmed)) return trimmed.toUpperCase();
  if (trimmed.startsWith("gray!")) return "E5E7EB";
  return void 0;
}
function stripCommentsPreservingListings(source) {
  const lines = source.split(/\r?\n/);
  const out = [];
  let inListing = false;
  for (const line of lines) {
    if (!inListing && /\\begin\{lstlisting\}/.test(line)) {
      inListing = true;
      out.push(line);
      continue;
    }
    if (inListing) {
      out.push(line);
      if (/\\end\{lstlisting\}/.test(line)) {
        inListing = false;
      }
      continue;
    }
    let cut = line.length;
    for (let i = 0; i < line.length; i++) {
      if (line[i] === "%" && (i === 0 || line[i - 1] !== "\\")) {
        cut = i;
        break;
      }
    }
    const stripped = line.slice(0, cut);
    if (cut === 0) {
      continue;
    }
    out.push(stripped);
  }
  return out.join("\n");
}
function skipWhitespace(src, pos) {
  while (pos < src.length && (src[pos] === " " || src[pos] === "	" || src[pos] === "\n" || src[pos] === "\r")) {
    pos++;
  }
  return pos;
}
function readBalancedGroup(src, pos, openChar, closeChar) {
  const start = skipWhitespace(src, pos);
  if (start >= src.length || src[start] !== openChar) {
    return null;
  }
  let depth = 0;
  let i = start;
  while (i < src.length) {
    const ch = src[i];
    if (ch === "\\" && i + 1 < src.length) {
      i += 2;
      continue;
    }
    if (ch === openChar) {
      depth++;
    } else if (ch === closeChar) {
      depth--;
      if (depth === 0) {
        return {
          value: src.slice(start + 1, i),
          nextPos: i + 1
        };
      }
    }
    i++;
  }
  return null;
}
function readBraceArg(src, pos) {
  return readBalancedGroup(src, pos, "{", "}");
}
function readOptArg(src, pos) {
  return readBalancedGroup(src, pos, "[", "]");
}
function readEnvironmentBody(src, afterBeginPos, envName) {
  const beginTag = `\\begin{${envName}}`;
  const endTag = `\\end{${envName}}`;
  let depth = 1;
  let i = afterBeginPos;
  while (i < src.length) {
    const nextBegin = src.indexOf(beginTag, i);
    const nextEnd = src.indexOf(endTag, i);
    if (nextEnd === -1) {
      return null;
    }
    if (nextBegin !== -1 && nextBegin < nextEnd) {
      depth++;
      i = nextBegin + beginTag.length;
    } else {
      depth--;
      if (depth === 0) {
        return {
          body: src.slice(afterBeginPos, nextEnd),
          nextPos: nextEnd + endTag.length
        };
      }
      i = nextEnd + endTag.length;
    }
  }
  return null;
}
function parsePreamble(rawTex) {
  const docStart = rawTex.indexOf("\\begin{document}");
  const preamble = docStart === -1 ? rawTex : rawTex.slice(0, docStart);
  let fontSizePt = 11;
  const docClassMatch = preamble.match(/\\documentclass(?:\[([^\]]*)\])?\{/);
  if (docClassMatch?.[1]) {
    const ptMatch = docClassMatch[1].match(/\b(10|11|12)pt\b/);
    if (ptMatch?.[1]) {
      fontSizePt = Number(ptMatch[1]);
    }
  }
  let mode = "report";
  let letterhead = true;
  let sectionBreaks = false;
  const pkgMatch = preamble.match(/\\usepackage(?:\[([^\]]*)\])?\{micto-doc\}/);
  if (pkgMatch?.[1]) {
    const opts = pkgMatch[1].split(",").map((o) => o.trim());
    if (opts.includes("formal")) {
      mode = "formal";
      sectionBreaks = true;
    } else if (opts.includes("letter")) {
      mode = "letter";
      sectionBreaks = false;
    } else if (opts.includes("compact")) {
      mode = "compact";
      sectionBreaks = false;
    } else if (opts.includes("report")) {
      mode = "report";
      sectionBreaks = false;
    }
    if (opts.includes("continuous")) sectionBreaks = false;
    if (opts.includes("sectionbreaks")) sectionBreaks = true;
    if (opts.includes("noletterhead")) letterhead = false;
  }
  const codeMatch = preamble.match(/\\mictodoccode\{([^}]*)\}/);
  const docCode = codeMatch?.[1]?.trim() ?? "";
  const titleMatch = preamble.match(/pdftitle=\{([^}]*)\}/);
  const title = titleMatch?.[1]?.trim() ?? "MICTO Document";
  return {
    mode,
    fontSizePt,
    letterhead,
    sectionBreaks,
    docCode,
    title,
    suppressFirstPageNum: false
  };
}
function makeRunProps(style, baseHalfPt) {
  const font = style.mono ? FONT_MONO : FONT_SANS;
  const size = style.sizeHalfPt ?? baseHalfPt;
  const parts = [
    `<w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:eastAsia="${font}" w:cs="${font}"/>`
  ];
  if (style.bold) parts.push("<w:b/>", "<w:bCs/>");
  if (style.italic) parts.push("<w:i/>", "<w:iCs/>");
  if (style.color) parts.push(`<w:color w:val="${style.color}"/>`);
  parts.push(`<w:sz w:val="${size}"/>`, `<w:szCs w:val="${size}"/>`);
  if (style.underline) parts.push('<w:u w:val="single"/>');
  if (style.mono) parts.push(`<w:shd w:val="clear" w:color="auto" w:fill="${COLORS.CodeBg}"/>`);
  return `<w:rPr>${parts.join("")}</w:rPr>`;
}
function makeTextRun(text3, style, baseHalfPt) {
  if (!text3) return "";
  const finalText = style.uppercase ? text3.toUpperCase() : text3;
  const preserve = /^\s|\s$|\s{2,}/.test(finalText) ? ' xml:space="preserve"' : "";
  return `<w:r>${makeRunProps(style, baseHalfPt)}<w:t${preserve}>${escapeXml(finalText)}</w:t></w:r>`;
}
function renderInlineRuns(tex, baseStyle, baseHalfPt) {
  let xml = "";
  let textBuf = "";
  let hasRightTab = false;
  let curStyle = { ...baseStyle };
  const flushText = () => {
    if (textBuf.length > 0) {
      const normalized = textBuf.replace(/[ \t\r\n]+/g, " ");
      xml += makeTextRun(normalized, curStyle, baseHalfPt);
      textBuf = "";
    }
  };
  let i = 0;
  while (i < tex.length) {
    const ch = tex[i];
    if (ch === "~") {
      textBuf += "\xA0";
      i++;
      continue;
    }
    if (ch === "-" && tex.slice(i, i + 3) === "---") {
      textBuf += "\u2014";
      i += 3;
      continue;
    }
    if (ch === "-" && tex.slice(i, i + 2) === "--") {
      textBuf += "\u2013";
      i += 2;
      continue;
    }
    if (ch === "`" && tex[i + 1] === "`") {
      textBuf += "\u201C";
      i += 2;
      continue;
    }
    if (ch === "'" && tex[i + 1] === "'") {
      textBuf += "\u201D";
      i += 2;
      continue;
    }
    if (ch === "{") {
      const grp = readBraceArg(tex, i);
      if (grp) {
        flushText();
        const inner = renderInlineRuns(grp.value, curStyle, baseHalfPt);
        xml += inner.xml;
        if (inner.hasRightTab) hasRightTab = true;
        i = grp.nextPos;
        continue;
      }
    }
    if (ch !== "\\") {
      textBuf += ch;
      i++;
      continue;
    }
    const next = tex[i + 1];
    if (!next) {
      i++;
      continue;
    }
    if (next === "\\") {
      flushText();
      xml += "<w:r><w:br/></w:r>";
      i += 2;
      const opt = readOptArg(tex, i);
      if (opt) i = opt.nextPos;
      continue;
    }
    if ("&%_#${} ".includes(next)) {
      textBuf += next === " " ? " " : next;
      i += 2;
      continue;
    }
    const cmdMatch = tex.slice(i + 1).match(/^([a-zA-Z@]+)\*?/);
    if (!cmdMatch) {
      i += 2;
      continue;
    }
    const cmd = cmdMatch[1];
    let pos = i + 1 + cmdMatch[0].length;
    if (cmd === "textbf" || cmd === "bf") {
      const arg = readBraceArg(tex, pos);
      if (arg) {
        flushText();
        const inner = renderInlineRuns(arg.value, { ...curStyle, bold: true }, baseHalfPt);
        xml += inner.xml;
        if (inner.hasRightTab) hasRightTab = true;
        i = arg.nextPos;
        continue;
      }
    }
    if (cmd === "textit" || cmd === "emph" || cmd === "textsl") {
      const arg = readBraceArg(tex, pos);
      if (arg) {
        flushText();
        const inner = renderInlineRuns(arg.value, { ...curStyle, italic: true }, baseHalfPt);
        xml += inner.xml;
        if (inner.hasRightTab) hasRightTab = true;
        i = arg.nextPos;
        continue;
      }
    }
    if (cmd === "underline") {
      const arg = readBraceArg(tex, pos);
      if (arg) {
        flushText();
        const inner = renderInlineRuns(arg.value, { ...curStyle, underline: true }, baseHalfPt);
        xml += inner.xml;
        if (inner.hasRightTab) hasRightTab = true;
        i = arg.nextPos;
        continue;
      }
    }
    if (cmd === "texttt" || cmd === "code" || cmd === "urlcode" || cmd === "url" || cmd === "nolinkurl") {
      const arg = readBraceArg(tex, pos);
      if (arg) {
        flushText();
        const monoStyle = cmd === "url" ? { ...curStyle, color: COLORS.MictoBlue, underline: true } : { ...curStyle, mono: true, sizeHalfPt: Math.max(16, (curStyle.sizeHalfPt ?? baseHalfPt) - 2) };
        xml += makeTextRun(arg.value.replace(/\\([&%_#{}])/g, "$1"), monoStyle, baseHalfPt);
        i = arg.nextPos;
        continue;
      }
    }
    if (cmd === "href") {
      const urlArg = readBraceArg(tex, pos);
      const labelArg = urlArg ? readBraceArg(tex, urlArg.nextPos) : null;
      if (urlArg && labelArg) {
        flushText();
        const inner = renderInlineRuns(
          labelArg.value,
          { ...curStyle, color: COLORS.MictoBlue, underline: true },
          baseHalfPt
        );
        xml += inner.xml;
        i = labelArg.nextPos;
        continue;
      }
    }
    if (cmd === "textcolor") {
      const colArg = readBraceArg(tex, pos);
      const txtArg = colArg ? readBraceArg(tex, colArg.nextPos) : null;
      if (colArg && txtArg) {
        flushText();
        const inner = renderInlineRuns(
          txtArg.value,
          { ...curStyle, color: resolveColor(colArg.value) ?? curStyle.color },
          baseHalfPt
        );
        xml += inner.xml;
        i = txtArg.nextPos;
        continue;
      }
    }
    if (cmd === "MakeUppercase") {
      const arg = readBraceArg(tex, pos);
      if (arg) {
        flushText();
        const inner = renderInlineRuns(arg.value, { ...curStyle, uppercase: true }, baseHalfPt);
        xml += inner.xml;
        i = arg.nextPos;
        continue;
      }
    }
    if (cmd === "note") {
      const arg = readBraceArg(tex, pos);
      if (arg) {
        flushText();
        const inner = renderInlineRuns(
          arg.value,
          { ...curStyle, italic: true, color: COLORS.TextMuted },
          baseHalfPt
        );
        xml += inner.xml;
        i = arg.nextPos;
        continue;
      }
    }
    if (cmd === "textbackslash") {
      textBuf += "\\";
      const empty = readBraceArg(tex, pos);
      i = empty ? empty.nextPos : pos;
      continue;
    }
    if (cmd === "textasciitilde") {
      textBuf += "~";
      const empty = readBraceArg(tex, pos);
      i = empty ? empty.nextPos : pos;
      continue;
    }
    if (cmd === "textasciicircum") {
      textBuf += "^";
      const empty = readBraceArg(tex, pos);
      i = empty ? empty.nextPos : pos;
      continue;
    }
    if (cmd === "hfill") {
      flushText();
      hasRightTab = true;
      xml += "<w:r><w:tab/></w:r>";
      i = pos;
      continue;
    }
    if (cmd === "hspace" || cmd === "quad" || cmd === "qquad") {
      if (cmd === "hspace") {
        const arg = readBraceArg(tex, pos);
        pos = arg ? arg.nextPos : pos;
      }
      textBuf += "  ";
      i = pos;
      continue;
    }
    if (cmd === "rule") {
      const liftOpt = readOptArg(tex, pos);
      if (liftOpt) pos = liftOpt.nextPos;
      const wArg = readBraceArg(tex, pos);
      const hArg = wArg ? readBraceArg(tex, wArg.nextPos) : null;
      i = hArg ? hArg.nextPos : wArg ? wArg.nextPos : pos;
      continue;
    }
    if (cmd === "fontsize" || cmd === "addtolength") {
      const a1 = readBraceArg(tex, pos);
      const a2 = a1 ? readBraceArg(tex, a1.nextPos) : null;
      i = a2 ? a2.nextPos : a1 ? a1.nextPos : pos;
      continue;
    }
    if (cmd === "raisebox") {
      const lift = readBraceArg(tex, pos);
      let p3 = lift ? lift.nextPos : pos;
      const opt1 = readOptArg(tex, p3);
      if (opt1) p3 = opt1.nextPos;
      const opt2 = readOptArg(tex, p3);
      if (opt2) p3 = opt2.nextPos;
      const content = readBraceArg(tex, p3);
      if (content) {
        flushText();
        const inner = renderInlineRuns(content.value, curStyle, baseHalfPt);
        xml += inner.xml;
        i = content.nextPos;
        continue;
      }
      i = p3;
      continue;
    }
    if (cmd === "makebox" || cmd === "framebox") {
      let p3 = pos;
      const opt1 = readOptArg(tex, p3);
      if (opt1) p3 = opt1.nextPos;
      const opt2 = readOptArg(tex, p3);
      if (opt2) p3 = opt2.nextPos;
      const content = readBraceArg(tex, p3);
      if (content) {
        flushText();
        const inner = renderInlineRuns(content.value, curStyle, baseHalfPt);
        xml += inner.xml;
        i = content.nextPos;
        continue;
      }
      i = p3;
      continue;
    }
    if (cmd === "resizebox") {
      const a1 = readBraceArg(tex, pos);
      const a2 = a1 ? readBraceArg(tex, a1.nextPos) : null;
      const content = a2 ? readBraceArg(tex, a2.nextPos) : null;
      if (content) {
        flushText();
        const inner = renderInlineRuns(content.value, curStyle, baseHalfPt);
        xml += inner.xml;
        i = content.nextPos;
        continue;
      }
      i = a2 ? a2.nextPos : pos;
      continue;
    }
    if (cmd === "scalebox") {
      const factor = readBraceArg(tex, pos);
      let p3 = factor ? factor.nextPos : pos;
      const opt = readOptArg(tex, p3);
      if (opt) p3 = opt.nextPos;
      const content = readBraceArg(tex, p3);
      if (content) {
        flushText();
        const inner = renderInlineRuns(content.value, curStyle, baseHalfPt);
        xml += inner.xml;
        i = content.nextPos;
        continue;
      }
      i = p3;
      continue;
    }
    if (cmd === "parbox") {
      const opt = readOptArg(tex, pos);
      if (opt) pos = opt.nextPos;
      const wArg = readBraceArg(tex, pos);
      const bodyArg = wArg ? readBraceArg(tex, wArg.nextPos) : null;
      if (bodyArg) {
        flushText();
        const inner = renderInlineRuns(bodyArg.value, curStyle, baseHalfPt);
        xml += inner.xml;
        i = bodyArg.nextPos;
        continue;
      }
    }
    if (cmd === "color") {
      const colArg = readBraceArg(tex, pos);
      if (colArg) {
        flushText();
        curStyle = { ...curStyle, color: resolveColor(colArg.value) ?? curStyle.color };
        i = colArg.nextPos;
        continue;
      }
    }
    if (cmd === "bfseries") {
      flushText();
      curStyle = { ...curStyle, bold: true };
      i = pos;
      continue;
    }
    if (cmd === "itshape") {
      flushText();
      curStyle = { ...curStyle, italic: true };
      i = pos;
      continue;
    }
    if (cmd === "ttfamily") {
      flushText();
      curStyle = { ...curStyle, mono: true };
      i = pos;
      continue;
    }
    if (cmd === "footnotesize" || cmd === "scriptsize" || cmd === "tiny") {
      flushText();
      curStyle = { ...curStyle, sizeHalfPt: Math.max(18, baseHalfPt - 2) };
      i = pos;
      continue;
    }
    if (cmd === "small") {
      flushText();
      curStyle = { ...curStyle, sizeHalfPt: Math.max(19, baseHalfPt - 2) };
      i = pos;
      continue;
    }
    if (cmd === "normalsize") {
      flushText();
      curStyle = { ...curStyle, sizeHalfPt: baseHalfPt };
      i = pos;
      continue;
    }
    if (cmd === "large") {
      flushText();
      curStyle = { ...curStyle, sizeHalfPt: baseHalfPt + 4 };
      i = pos;
      continue;
    }
    if (cmd === "Large") {
      flushText();
      curStyle = { ...curStyle, sizeHalfPt: baseHalfPt + 8 };
      i = pos;
      continue;
    }
    if (cmd === "LARGE") {
      flushText();
      curStyle = { ...curStyle, sizeHalfPt: baseHalfPt + 12 };
      i = pos;
      continue;
    }
    if (cmd === "noindent" || cmd === "centering" || cmd === "raggedright" || cmd === "raggedleft" || cmd === "singlespacing" || cmd === "doublespacing" || cmd === "normalfont" || cmd === "sffamily" || cmd === "relax" || cmd === "par" || cmd === "newline" || cmd === "phantomsection" || cmd === "vfill" || cmd === "medskip" || cmd === "bigskip" || cmd === "smallskip" || cmd === "selectfont" || cmd === "hrule" || cmd === "hrulefill") {
      if (cmd === "newline") {
        flushText();
        xml += "<w:r><w:br/></w:r>";
      }
      i = pos;
      continue;
    }
    if (cmd === "label" || cmd === "setstretch" || cmd === "vspace" || cmd === "setlength" || cmd === "renewcommand" || cmd === "thispagestyle" || cmd === "pagestyle" || cmd === "needspace" || cmd === "rowcolor") {
      const arg1 = readBraceArg(tex, pos);
      pos = arg1 ? arg1.nextPos : pos;
      if (cmd === "setlength" || cmd === "renewcommand") {
        const arg2 = readBraceArg(tex, pos);
        pos = arg2 ? arg2.nextPos : pos;
      }
      i = pos;
      continue;
    }
    if (cmd === "ref" || cmd === "pageref" || cmd === "cite" || cmd === "parencite" || cmd === "textcite") {
      const arg = readBraceArg(tex, pos);
      if (arg) {
        textBuf += `[${arg.value}]`;
        i = arg.nextPos;
        continue;
      }
    }
    i = pos;
  }
  flushText();
  return { xml, hasRightTab };
}
function makeParagraph(runsXml, opts = {}) {
  const pPr = [];
  if (opts.styleId) pPr.push(`<w:pStyle w:val="${opts.styleId}"/>`);
  if (opts.keepNext) pPr.push("<w:keepNext/>");
  if (opts.keepLines) pPr.push("<w:keepLines/>");
  if (opts.pageBreakBefore) pPr.push("<w:pageBreakBefore/>");
  if (opts.numId !== void 0) {
    pPr.push(`<w:numPr><w:ilvl w:val="${opts.ilvl ?? 0}"/><w:numId w:val="${opts.numId}"/></w:numPr>`);
  }
  if (opts.topBorder || opts.bottomBorder) {
    const bParts = [];
    if (opts.topBorder) {
      bParts.push(`<w:top w:val="single" w:sz="${opts.topBorder.sz}" w:space="6" w:color="${opts.topBorder.color}"/>`);
    }
    if (opts.bottomBorder) {
      bParts.push(`<w:bottom w:val="single" w:sz="${opts.bottomBorder.sz}" w:space="6" w:color="${opts.bottomBorder.color}"/>`);
    }
    pPr.push(`<w:pBdr>${bParts.join("")}</w:pBdr>`);
  }
  if (opts.rightTabPos !== void 0) {
    pPr.push(`<w:tabs><w:tab w:val="right" w:pos="${opts.rightTabPos}"/></w:tabs>`);
  }
  const spacingAttrs = [];
  if (opts.spaceBefore !== void 0) spacingAttrs.push(`w:before="${opts.spaceBefore}"`);
  if (opts.spaceAfter !== void 0) spacingAttrs.push(`w:after="${opts.spaceAfter}"`);
  if (opts.lineSpacing !== void 0) {
    spacingAttrs.push(`w:line="${opts.lineSpacing}" w:lineRule="auto"`);
  }
  if (spacingAttrs.length > 0) {
    pPr.push(`<w:spacing ${spacingAttrs.join(" ")}/>`);
  }
  const indAttrs = [];
  if (opts.leftIndent !== void 0) indAttrs.push(`w:left="${opts.leftIndent}"`);
  if (opts.firstLineIndent !== void 0 && opts.firstLineIndent > 0) {
    indAttrs.push(`w:firstLine="${opts.firstLineIndent}"`);
  }
  if (opts.hangingIndent !== void 0 && opts.hangingIndent > 0) {
    indAttrs.push(`w:hanging="${opts.hangingIndent}"`);
  }
  if (indAttrs.length > 0) {
    pPr.push(`<w:ind ${indAttrs.join(" ")}/>`);
  }
  if (opts.align) {
    pPr.push(`<w:jc w:val="${opts.align}"/>`);
  }
  const pPrXml = pPr.length > 0 ? `<w:pPr>${pPr.join("")}</w:pPr>` : "";
  return `<w:p>${pPrXml}${runsXml}</w:p>`;
}
function defaultBodyParagraphOpts(meta) {
  switch (meta.mode) {
    case "letter":
      return { align: "both", spaceBefore: 0, spaceAfter: 160, lineSpacing: 240 };
    case "compact":
      return { align: "both", spaceBefore: 0, spaceAfter: 80, lineSpacing: 268 };
    case "formal":
      return { align: "both", spaceBefore: 0, spaceAfter: 0, lineSpacing: 480, firstLineIndent: 567 };
    case "report":
    default:
      return { align: "both", spaceBefore: 0, spaceAfter: 120, lineSpacing: 288 };
  }
}
function tryRenderStandaloneRule(trimmed) {
  const withoutNoIndent = trimmed.replace(/^\\noindent\s*/, "").replace(/\\par\s*$/, "").trim();
  if (withoutNoIndent === "\\hrule" || withoutNoIndent === "\\hrulefill") {
    return makeParagraph("", {
      spaceBefore: 40,
      spaceAfter: 120,
      bottomBorder: { color: COLORS.RuleGray, sz: 6 }
    });
  }
  const tcRule = withoutNoIndent.match(
    /^\\textcolor\{([^}]+)\}\s*\{\s*\\rule(?:\[[^\]]*\])?\{[^}]*\}\{([^}]*)\}\s*\}$/
  );
  const colRule = withoutNoIndent.match(
    /^\{\s*\\color\{([^}]+)\}\s*\\rule(?:\[[^\]]*\])?\{[^}]*\}\{([^}]*)\}\s*\}$/
  );
  const bareRule = withoutNoIndent.match(
    /^\\rule(?:\[[^\]]*\])?\{[^}]*\}\{([^}]*)\}$/
  );
  let colorName;
  let thicknessStr;
  if (tcRule) {
    colorName = tcRule[1];
    thicknessStr = tcRule[2];
  } else if (colRule) {
    colorName = colRule[1];
    thicknessStr = colRule[2];
  } else if (bareRule) {
    thicknessStr = bareRule[1];
  } else {
    return null;
  }
  const color = resolveColor(colorName) ?? COLORS.RuleGray;
  const ptMatch = thicknessStr?.match(/([\d.]+)\s*pt/i);
  const mmMatch = thicknessStr?.match(/([\d.]+)\s*mm/i);
  let ptVal = 0.8;
  if (ptMatch?.[1]) ptVal = Number(ptMatch[1]);
  else if (mmMatch?.[1]) ptVal = Number(mmMatch[1]) * 2.835;
  const sz = Math.max(4, Math.min(24, Math.round(ptVal * 8)));
  return makeParagraph("", {
    spaceBefore: 40,
    spaceAfter: 120,
    bottomBorder: { color, sz }
  });
}
function renderPlainParagraph(tex, ctx, overrideOpts = {}, baseStyle = {}) {
  const trimmed = tex.trim();
  if (!trimmed) return "";
  const ruleXml = tryRenderStandaloneRule(trimmed);
  if (ruleXml) return ruleXml;
  const hasNoIndent = /^\\noindent\b/.test(trimmed);
  const hasCentering = /\\centering\b/.test(trimmed);
  const hasRaggedRight = /\\raggedright\b/.test(trimmed);
  const hasRaggedLeft = /\\raggedleft\b/.test(trimmed);
  const baseHalfPt = ctx.meta.fontSizePt * 2;
  const { xml, hasRightTab } = renderInlineRuns(trimmed, baseStyle, baseHalfPt);
  if (!xml) return "";
  const opts = {
    ...defaultBodyParagraphOpts(ctx.meta),
    ...overrideOpts
  };
  if (hasNoIndent) {
    opts.firstLineIndent = 0;
  }
  if (hasRightTab) {
    opts.rightTabPos = ctx.contentWidthTwips;
    if (!overrideOpts.align) opts.align = "left";
  }
  if (!overrideOpts.align) {
    if (hasCentering) opts.align = "center";
    else if (hasRaggedLeft) opts.align = "right";
    else if (hasRaggedRight) opts.align = "left";
  }
  return makeParagraph(xml, opts);
}
function parseColumnSpec(spec, contentWidthTwips) {
  const hasBorders = spec.includes("|");
  const cols = [];
  let i = 0;
  while (i < spec.length) {
    const ch = spec[i];
    if (ch === "|" || ch === " " || ch === "	") {
      i++;
      continue;
    }
    if (ch === "@" || ch === ">" || ch === "<") {
      const grp = readBraceArg(spec, i + 1);
      i = grp ? grp.nextPos : i + 1;
      continue;
    }
    if (ch === "L" || ch === "X" || ch === "l") {
      cols.push({ align: "left", widthRatio: null });
      i++;
      continue;
    }
    if (ch === "c") {
      cols.push({ align: "center", widthRatio: null });
      i++;
      continue;
    }
    if (ch === "r") {
      cols.push({ align: "right", widthRatio: null });
      i++;
      continue;
    }
    if (ch === "P" || ch === "R" || ch === "C" || ch === "p" || ch === "m" || ch === "b") {
      const arg = readBraceArg(spec, i + 1);
      let ratio = null;
      if (arg) {
        const tw = arg.value.match(/([\d.]+)\s*\\(?:textwidth|linewidth)/);
        const cm = arg.value.match(/([\d.]+)\s*cm/);
        const mm = arg.value.match(/([\d.]+)\s*mm/);
        const inch = arg.value.match(/([\d.]+)\s*in/);
        if (tw?.[1]) {
          ratio = Number(tw[1]);
        } else if (cm?.[1]) {
          ratio = Number(cm[1]) * 566.93 / contentWidthTwips;
        } else if (mm?.[1]) {
          ratio = Number(mm[1]) * 56.693 / contentWidthTwips;
        } else if (inch?.[1]) {
          ratio = Number(inch[1]) * 1440 / contentWidthTwips;
        }
        i = arg.nextPos;
      } else {
        i++;
      }
      const align = ch === "R" ? "right" : ch === "C" ? "center" : "left";
      cols.push({ align, widthRatio: ratio });
      continue;
    }
    i++;
  }
  if (cols.length === 0) {
    cols.push({ align: "left", widthRatio: 1 });
  }
  const fixedSum = cols.reduce((s, c) => s + (c.widthRatio ?? 0), 0);
  const flexCount = cols.filter((c) => c.widthRatio === null).length;
  const remaining = Math.max(0.15, 1 - fixedSum);
  const flexRatio = flexCount > 0 ? remaining / flexCount : 0;
  const rawRatios = cols.map((c) => c.widthRatio ?? flexRatio);
  const totalRatio = rawRatios.reduce((s, r) => s + r, 0) || 1;
  const widths = rawRatios.map((r) => Math.max(600, Math.round(r / totalRatio * contentWidthTwips)));
  return { cols, widths, hasBorders };
}
function splitLatexRows(body) {
  const rows = [];
  let cur = "";
  let depth = 0;
  let i = 0;
  while (i < body.length) {
    const ch = body[i];
    if (ch === "\\" && body[i + 1] === "\\" && depth === 0) {
      rows.push(cur);
      cur = "";
      i += 2;
      const opt = readOptArg(body, i);
      if (opt) i = opt.nextPos;
      continue;
    }
    if (ch === "\\" && i + 1 < body.length) {
      cur += body.slice(i, i + 2);
      i += 2;
      continue;
    }
    if (ch === "{") depth++;
    else if (ch === "}") depth = Math.max(0, depth - 1);
    cur += ch;
    i++;
  }
  if (cur.trim()) rows.push(cur);
  return rows;
}
function splitLatexCells(row) {
  const cells = [];
  let cur = "";
  let depth = 0;
  let i = 0;
  while (i < row.length) {
    const ch = row[i];
    if (ch === "\\" && i + 1 < row.length) {
      cur += row.slice(i, i + 2);
      i += 2;
      continue;
    }
    if (ch === "{") depth++;
    else if (ch === "}") depth = Math.max(0, depth - 1);
    if (ch === "&" && depth === 0) {
      cells.push(cur);
      cur = "";
      i++;
      continue;
    }
    cur += ch;
    i++;
  }
  cells.push(cur);
  return cells;
}
function renderLatexTable(colSpec, tableBody, ctx, fontSizeHalfPt, overrideBorders) {
  const { cols, widths, hasBorders: specBorders } = parseColumnSpec(colSpec, ctx.contentWidthTwips);
  const hasBorders = overrideBorders ?? specBorders;
  const rows = splitLatexRows(tableBody);
  const tblBorders = hasBorders ? `<w:tblBorders>
        <w:top w:val="single" w:sz="4" w:space="0" w:color="${COLORS.RuleGray}"/>
        <w:left w:val="single" w:sz="4" w:space="0" w:color="${COLORS.RuleGray}"/>
        <w:bottom w:val="single" w:sz="4" w:space="0" w:color="${COLORS.RuleGray}"/>
        <w:right w:val="single" w:sz="4" w:space="0" w:color="${COLORS.RuleGray}"/>
        <w:insideH w:val="single" w:sz="4" w:space="0" w:color="${COLORS.RuleGray}"/>
        <w:insideV w:val="single" w:sz="4" w:space="0" w:color="${COLORS.RuleGray}"/>
      </w:tblBorders>` : `<w:tblBorders>
        <w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        <w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        <w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        <w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        <w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        <w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/>
      </w:tblBorders>`;
  const gridCols = widths.map((w) => `<w:gridCol w:w="${w}"/>`).join("");
  const xmlRows = [];
  for (const rawRow of rows) {
    let cleaned = rawRow.replace(/\\hline\b/g, "").replace(/\\toprule\b/g, "").replace(/\\midrule\b/g, "").replace(/\\bottomrule\b/g, "").replace(/\\cline\{[^}]*\}/g, "").replace(/\\endhead\b/g, "").replace(/\\endfirsthead\b/g, "").trim();
    if (!cleaned) continue;
    let rowFill;
    let isHeaderRow = false;
    if (/\\headrowgray\b/.test(cleaned)) {
      rowFill = "E5E7EB";
      isHeaderRow = true;
      cleaned = cleaned.replace(/\\headrowgray\b/g, "").trim();
    } else if (/\\headrow\b/.test(cleaned)) {
      rowFill = COLORS.MictoTint;
      isHeaderRow = true;
      cleaned = cleaned.replace(/\\headrow\b/g, "").trim();
    } else {
      const rc = cleaned.match(/\\rowcolor\{([^}]+)\}/);
      if (rc?.[1]) {
        rowFill = resolveColor(rc[1]);
        cleaned = cleaned.replace(/\\rowcolor\{[^}]+\}/g, "").trim();
      }
    }
    const rawCells = splitLatexCells(cleaned);
    let colIdx = 0;
    const xmlCells = [];
    for (const rawCell of rawCells) {
      let cellText = rawCell.trim();
      let span = 1;
      let cellAlign = cols[colIdx]?.align ?? "left";
      if (cellText.startsWith("\\multicolumn")) {
        const p1 = readBraceArg(cellText, "\\multicolumn".length);
        const p22 = p1 ? readBraceArg(cellText, p1.nextPos) : null;
        const p3 = p22 ? readBraceArg(cellText, p22.nextPos) : null;
        if (p1 && p22 && p3) {
          span = Math.max(1, Number(p1.value.trim()) || 1);
          if (p22.value.includes("c") || p22.value.includes("C")) cellAlign = "center";
          else if (p22.value.includes("r") || p22.value.includes("R")) cellAlign = "right";
          else cellAlign = "left";
          cellText = p3.value.trim();
        }
      }
      let cellFill = rowFill;
      const cellColorMatch = cellText.match(/\\cellcolor\{([^}]+)\}/);
      if (cellColorMatch?.[1]) {
        cellFill = resolveColor(cellColorMatch[1]);
        cellText = cellText.replace(/\\cellcolor\{[^}]+\}/g, "").trim();
      }
      let cellWidth = 0;
      for (let s = 0; s < span; s++) {
        cellWidth += widths[Math.min(colIdx + s, widths.length - 1)] ?? 1500;
      }
      const tcPr = [`<w:tcW w:w="${cellWidth}" w:type="dxa"/>`];
      if (span > 1) tcPr.push(`<w:gridSpan w:val="${span}"/>`);
      if (cellFill) tcPr.push(`<w:shd w:val="clear" w:color="auto" w:fill="${cellFill}"/>`);
      tcPr.push('<w:vAlign w:val="top"/>');
      const { xml: runsXml } = renderInlineRuns(cellText, {}, fontSizeHalfPt);
      const cellPara = makeParagraph(runsXml, {
        align: cellAlign,
        spaceBefore: 0,
        spaceAfter: 0,
        lineSpacing: 252
      });
      xmlCells.push(`<w:tc><w:tcPr>${tcPr.join("")}</w:tcPr>${cellPara}</w:tc>`);
      colIdx += span;
    }
    while (colIdx < cols.length) {
      const w = widths[colIdx] ?? 1500;
      const fillXml = rowFill ? `<w:shd w:val="clear" w:color="auto" w:fill="${rowFill}"/>` : "";
      xmlCells.push(
        `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${fillXml}</w:tcPr><w:p/></w:tc>`
      );
      colIdx++;
    }
    const trPr = `<w:trPr><w:cantSplit/>${isHeaderRow ? "<w:tblHeader/>" : ""}</w:trPr>`;
    xmlRows.push(`<w:tr>${trPr}${xmlCells.join("")}</w:tr>`);
  }
  if (xmlRows.length === 0) {
    return "";
  }
  const cellMarLeft = hasBorders ? 110 : 0;
  const cellMarRight = hasBorders ? 110 : 80;
  const cellMarTB = hasBorders ? 80 : 50;
  return `<w:tbl>
    <w:tblPr>
      <w:tblW w:w="${ctx.contentWidthTwips}" w:type="dxa"/>
      ${tblBorders}
      <w:tblLayout w:type="fixed"/>
      <w:tblCellMar>
        <w:top w:w="${cellMarTB}" w:type="dxa"/>
        <w:left w:w="${cellMarLeft}" w:type="dxa"/>
        <w:bottom w:w="${cellMarTB}" w:type="dxa"/>
        <w:right w:w="${cellMarRight}" w:type="dxa"/>
      </w:tblCellMar>
    </w:tblPr>
    <w:tblGrid>${gridCols}</w:tblGrid>
    ${xmlRows.join("\n")}
  </w:tbl>`;
}
function renderCalloutBox(kind, title, bodyTex, ctx) {
  const palette = kind === "alert" ? { bg: COLORS.AlertRedBg, border: COLORS.AlertRed, titleBg: COLORS.AlertRedBg, titleColor: COLORS.AlertRed } : kind === "warn" ? { bg: COLORS.WarnAmberBg, border: COLORS.WarnAmber, titleBg: COLORS.WarnAmberBg, titleColor: COLORS.WarnAmber } : { bg: COLORS.MictoTint, border: COLORS.MictoBlue, titleBg: COLORS.MictoBlue, titleColor: "FFFFFF" };
  const smallHalfPt = Math.max(19, ctx.meta.fontSizePt * 2 - 2);
  const { xml: titleRuns } = renderInlineRuns(title, { bold: true, color: palette.titleColor }, smallHalfPt);
  const titlePara = makeParagraph(titleRuns, { spaceBefore: 0, spaceAfter: 0, lineSpacing: 240 });
  const bodyParas = bodyTex.split(/\n\s*\n/).map((chunk) => chunk.trim()).filter(Boolean).map((chunk) => {
    const { xml } = renderInlineRuns(chunk, {}, smallHalfPt);
    return makeParagraph(xml, { align: "both", spaceBefore: 0, spaceAfter: 60, lineSpacing: 260 });
  }).join("\n");
  return `<w:tbl>
    <w:tblPr>
      <w:tblW w:w="${ctx.contentWidthTwips}" w:type="dxa"/>
      <w:tblBorders>
        <w:top w:val="single" w:sz="6" w:space="0" w:color="${palette.border}"/>
        <w:left w:val="single" w:sz="18" w:space="0" w:color="${palette.border}"/>
        <w:bottom w:val="single" w:sz="6" w:space="0" w:color="${palette.border}"/>
        <w:right w:val="single" w:sz="6" w:space="0" w:color="${palette.border}"/>
        <w:insideH w:val="single" w:sz="4" w:space="0" w:color="${palette.border}"/>
        <w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/>
      </w:tblBorders>
      <w:tblLayout w:type="fixed"/>
      <w:tblCellMar>
        <w:top w:w="90" w:type="dxa"/>
        <w:left w:w="140" w:type="dxa"/>
        <w:bottom w:w="90" w:type="dxa"/>
        <w:right w:w="140" w:type="dxa"/>
      </w:tblCellMar>
    </w:tblPr>
    <w:tblGrid><w:gridCol w:w="${ctx.contentWidthTwips}"/></w:tblGrid>
    <w:tr>
      <w:trPr><w:cantSplit/></w:trPr>
      <w:tc>
        <w:tcPr>
          <w:tcW w:w="${ctx.contentWidthTwips}" w:type="dxa"/>
          <w:shd w:val="clear" w:color="auto" w:fill="${palette.titleBg}"/>
        </w:tcPr>
        ${titlePara}
      </w:tc>
    </w:tr>
    <w:tr>
      <w:trPr><w:cantSplit/></w:trPr>
      <w:tc>
        <w:tcPr>
          <w:tcW w:w="${ctx.contentWidthTwips}" w:type="dxa"/>
          <w:shd w:val="clear" w:color="auto" w:fill="${palette.bg}"/>
        </w:tcPr>
        ${bodyParas || "<w:p/>"}
      </w:tc>
    </w:tr>
  </w:tbl>
  ${makeParagraph("", { spaceBefore: 0, spaceAfter: 80 })}`;
}
function renderCodeListing(caption, code, ctx) {
  const blocks = [];
  const baseHalfPt = ctx.meta.fontSizePt * 2;
  if (caption) {
    ctx.listingCount++;
    const labelRun = makeTextRun(`Listing ${ctx.listingCount}`, { bold: true }, baseHalfPt);
    const { xml: capRuns } = renderInlineRuns(caption, { italic: true }, baseHalfPt);
    blocks.push(
      makeParagraph(labelRun, { spaceBefore: 120, spaceAfter: 20, keepNext: true }),
      makeParagraph(capRuns, { spaceBefore: 0, spaceAfter: 80, keepNext: true })
    );
  }
  const trimmedCode = code.replace(/^\r?\n/, "").replace(/\r?\n$/, "");
  const codeLines = trimmedCode.split(/\r?\n/);
  const codeHalfPt = 18;
  const codeParas = codeLines.map((line) => {
    const run = makeTextRun(line.length > 0 ? line : " ", { mono: true }, codeHalfPt);
    return makeParagraph(run, { spaceBefore: 0, spaceAfter: 0, lineSpacing: 220 });
  }).join("\n");
  blocks.push(`<w:tbl>
    <w:tblPr>
      <w:tblW w:w="${ctx.contentWidthTwips}" w:type="dxa"/>
      <w:tblBorders>
        <w:top w:val="single" w:sz="4" w:space="0" w:color="${COLORS.RuleGray}"/>
        <w:left w:val="single" w:sz="4" w:space="0" w:color="${COLORS.RuleGray}"/>
        <w:bottom w:val="single" w:sz="4" w:space="0" w:color="${COLORS.RuleGray}"/>
        <w:right w:val="single" w:sz="4" w:space="0" w:color="${COLORS.RuleGray}"/>
      </w:tblBorders>
      <w:tblLayout w:type="fixed"/>
      <w:tblCellMar>
        <w:top w:w="100" w:type="dxa"/>
        <w:left w:w="140" w:type="dxa"/>
        <w:bottom w:w="100" w:type="dxa"/>
        <w:right w:w="140" w:type="dxa"/>
      </w:tblCellMar>
    </w:tblPr>
    <w:tblGrid><w:gridCol w:w="${ctx.contentWidthTwips}"/></w:tblGrid>
    <w:tr>
      <w:tc>
        <w:tcPr>
          <w:tcW w:w="${ctx.contentWidthTwips}" w:type="dxa"/>
          <w:shd w:val="clear" w:color="auto" w:fill="${COLORS.CodeBg}"/>
        </w:tcPr>
        ${codeParas}
      </w:tc>
    </w:tr>
  </w:tbl>
  ${makeParagraph("", { spaceBefore: 0, spaceAfter: 80 })}`);
  return blocks.join("\n");
}
function renderSignatoryCell(label, name, title, office, widthTwips, ctx) {
  const baseHalfPt = ctx.meta.fontSizePt * 2;
  const smallHalfPt = Math.max(19, baseHalfPt - 2);
  const paras = [];
  if (label.trim()) {
    const { xml } = renderInlineRuns(label, {}, baseHalfPt);
    paras.push(makeParagraph(xml, { spaceBefore: 0, spaceAfter: 440, lineSpacing: 240, keepNext: true }));
  } else {
    paras.push(makeParagraph("", { spaceBefore: 0, spaceAfter: 240, keepNext: true }));
  }
  const { xml: nameXml } = renderInlineRuns(name, { bold: true }, baseHalfPt);
  paras.push(makeParagraph(nameXml, { spaceBefore: 0, spaceAfter: 20, lineSpacing: 240, keepNext: true }));
  if (title.trim()) {
    const { xml: titleXml } = renderInlineRuns(title, {}, smallHalfPt);
    paras.push(makeParagraph(titleXml, { spaceBefore: 0, spaceAfter: 20, lineSpacing: 240, keepNext: true }));
  }
  if (office.trim()) {
    const { xml: officeXml } = renderInlineRuns(office, { color: COLORS.TextMuted }, smallHalfPt);
    paras.push(makeParagraph(officeXml, { spaceBefore: 0, spaceAfter: 0, lineSpacing: 240 }));
  }
  return `<w:tc><w:tcPr><w:tcW w:w="${widthTwips}" w:type="dxa"/></w:tcPr>${paras.join("")}</w:tc>`;
}
function renderBorderlessTable(gridWidths, cellsXml, totalWidth) {
  const grid = gridWidths.map((w) => `<w:gridCol w:w="${w}"/>`).join("");
  return `<w:tbl>
    <w:tblPr>
      <w:tblW w:w="${totalWidth}" w:type="dxa"/>
      <w:tblBorders>
        <w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        <w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        <w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        <w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        <w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        <w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/>
      </w:tblBorders>
      <w:tblLayout w:type="fixed"/>
      <w:tblCellMar>
        <w:top w:w="0" w:type="dxa"/>
        <w:left w:w="0" w:type="dxa"/>
        <w:bottom w:w="0" w:type="dxa"/>
        <w:right w:w="0" w:type="dxa"/>
      </w:tblCellMar>
    </w:tblPr>
    <w:tblGrid>${grid}</w:tblGrid>
    <w:tr><w:trPr><w:cantSplit/></w:trPr>${cellsXml}</w:tr>
  </w:tbl>
  ${makeParagraph("", { spaceBefore: 0, spaceAfter: 120 })}`;
}
function makeInlineImageParagraph(relId, drawingId, fileName, widthEmu, heightEmu) {
  const run = `<w:r>
    <w:drawing>
      <wp:inline distT="0" distB="0" distL="0" distR="0">
        <wp:extent cx="${widthEmu}" cy="${heightEmu}"/>
        <wp:effectExtent l="0" t="0" r="0" b="0"/>
        <wp:docPr id="${drawingId}" name="${escapeXml(fileName)}"/>
        <wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>
        <a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
          <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
            <pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
              <pic:nvPicPr>
                <pic:cNvPr id="${drawingId}" name="${escapeXml(fileName)}"/>
                <pic:cNvPicPr/>
              </pic:nvPicPr>
              <pic:blipFill>
                <a:blip r:embed="${relId}"/>
                <a:stretch><a:fillRect/></a:stretch>
              </pic:blipFill>
              <pic:spPr>
                <a:xfrm><a:off x="0" y="0"/><a:ext cx="${widthEmu}" cy="${heightEmu}"/></a:xfrm>
                <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
              </pic:spPr>
            </pic:pic>
          </a:graphicData>
        </a:graphic>
      </wp:inline>
    </w:drawing>
  </w:r>`;
  return makeParagraph(run, { align: "center", spaceBefore: 60, spaceAfter: 120 });
}
function spawnSimple(command, args, cwd, env) {
  return new Promise((resolve) => {
    const child = spawn3(command, args, {
      cwd,
      env,
      stdio: "ignore",
      windowsHide: true
    });
    child.on("error", () => resolve(1));
    child.on("close", (code) => resolve(code ?? 1));
  });
}
async function renderTikzSnippetToPng(tikzBlock, ctx) {
  const tempDir = await fsp5.mkdtemp(path9.join(os2.tmpdir(), "micto-tikz-"));
  try {
    const texSource = `\\documentclass[border=4pt]{standalone}
\\usepackage[T1]{fontenc}
\\usepackage[utf8]{inputenc}
\\usepackage[scaled=0.95]{helvet}
\\renewcommand{\\familydefault}{\\sfdefault}
\\usepackage{xcolor}
\\usepackage{tikz}
\\usetikzlibrary{positioning, shapes.geometric, arrows.meta, fit, backgrounds, calc}
\\definecolor{MictoBlue}{HTML}{3C54A5}
\\definecolor{MictoBlueDark}{HTML}{273975}
\\definecolor{MictoTint}{HTML}{EEF2FA}
\\definecolor{RuleGray}{HTML}{94A3B8}
\\definecolor{TextMuted}{HTML}{475569}
\\definecolor{AlertRed}{HTML}{991B1B}
\\definecolor{AlertRedBg}{HTML}{FEF2F2}
\\definecolor{WarnAmber}{HTML}{92400E}
\\definecolor{WarnAmberBg}{HTML}{FFFBEB}
\\definecolor{ZoneGray}{HTML}{F8FAFC}
\\definecolor{OkGreen}{HTML}{166534}
\\definecolor{OkGreenBg}{HTML}{F0FDF4}
\\begin{document}
${tikzBlock}
\\end{document}
`;
    const texFile = path9.join(tempDir, "diagram.tex");
    await fsp5.writeFile(texFile, texSource, "utf8");
    const latexCode = await spawnSimple(
      "pdflatex",
      ["-interaction=nonstopmode", "-halt-on-error", "diagram.tex"],
      tempDir
    );
    if (latexCode !== 0) return null;
    const pdfPath = path9.join(tempDir, "diagram.pdf");
    if (!fs7.existsSync(pdfPath)) return null;
    const ppmCode = await spawnSimple(
      "pdftoppm",
      ["-png", "-r", "300", "-singlefile", pdfPath, path9.join(tempDir, "diagram")],
      tempDir
    );
    const pngPath = path9.join(tempDir, "diagram.png");
    if (ppmCode !== 0 || !fs7.existsSync(pngPath)) return null;
    return await fsp5.readFile(pngPath);
  } catch {
    return null;
  } finally {
    await fsp5.rm(tempDir, { recursive: true, force: true });
  }
}
function renderListItems(body, numId, level, ctx) {
  const blocks = [];
  const baseHalfPt = ctx.meta.fontSizePt * 2;
  let i = 0;
  const items = [];
  let current = "";
  let inItem = false;
  let nestDepth = 0;
  while (i < body.length) {
    if (body.startsWith("\\begin{itemize}", i) || body.startsWith("\\begin{enumerate}", i)) {
      const len = body.startsWith("\\begin{itemize}", i) ? "\\begin{itemize}".length : "\\begin{enumerate}".length;
      nestDepth++;
      if (inItem) current += body.slice(i, i + len);
      i += len;
      continue;
    }
    if (body.startsWith("\\end{itemize}", i) || body.startsWith("\\end{enumerate}", i)) {
      const len = body.startsWith("\\end{itemize}", i) ? "\\end{itemize}".length : "\\end{enumerate}".length;
      nestDepth = Math.max(0, nestDepth - 1);
      if (inItem) current += body.slice(i, i + len);
      i += len;
      continue;
    }
    if (nestDepth === 0 && body.startsWith("\\item", i) && !/[a-zA-Z]/.test(body[i + 5] ?? "")) {
      if (inItem) items.push(current.trim());
      inItem = true;
      current = "";
      i += 5;
      const opt = readOptArg(body, i);
      if (opt) {
        current += `\\textbf{${opt.value}} `;
        i = opt.nextPos;
      }
      continue;
    }
    if (inItem) current += body[i];
    i++;
  }
  if (inItem && current.trim()) items.push(current.trim());
  for (const item of items) {
    const nestedMatch = item.match(/\\begin\{(itemize|enumerate)\}/);
    if (nestedMatch && nestedMatch.index !== void 0) {
      const envName = nestedMatch[1];
      const before = item.slice(0, nestedMatch.index).trim();
      const afterBegin = nestedMatch.index + nestedMatch[0].length;
      const nestedEnv = readEnvironmentBody(item, afterBegin, envName);
      if (before) {
        const { xml } = renderInlineRuns(before, {}, baseHalfPt);
        blocks.push(
          makeParagraph(xml, {
            styleId: "ListParagraph",
            align: "both",
            numId,
            ilvl: level,
            spaceBefore: 0,
            spaceAfter: 50,
            lineSpacing: ctx.meta.mode === "formal" ? 480 : 276
          })
        );
      }
      if (nestedEnv) {
        blocks.push(
          renderListItems(nestedEnv.body, envName === "itemize" ? 1 : 2, Math.min(2, level + 1), ctx)
        );
      }
    } else {
      const { xml } = renderInlineRuns(item, {}, baseHalfPt);
      blocks.push(
        makeParagraph(xml, {
          styleId: "ListParagraph",
          align: "both",
          numId,
          ilvl: level,
          spaceBefore: 0,
          spaceAfter: 50,
          lineSpacing: ctx.meta.mode === "formal" ? 480 : 276
        })
      );
    }
  }
  return blocks.join("\n");
}
async function parseBodyToWordXml(bodyTex, ctx) {
  const blocks = [];
  const baseHalfPt = ctx.meta.fontSizePt * 2;
  let textBuffer = "";
  const flushParagraphs = () => {
    const raw = textBuffer;
    textBuffer = "";
    if (!raw.trim()) return;
    const chunks = raw.split(/\n\s*\n/);
    for (const chunk of chunks) {
      const pXml = renderPlainParagraph(chunk, ctx);
      if (pXml) blocks.push(pXml);
    }
  };
  let i = 0;
  while (i < bodyTex.length) {
    if (bodyTex[i] !== "\\") {
      textBuffer += bodyTex[i];
      i++;
      continue;
    }
    if (bodyTex.startsWith("\\begin{", i)) {
      const envArg = readBraceArg(bodyTex, i + "\\begin".length);
      if (envArg) {
        const envName = envArg.value.trim();
        const env = readEnvironmentBody(bodyTex, envArg.nextPos, envName);
        if (env) {
          flushParagraphs();
          i = env.nextPos;
          if (envName === "itemize" || envName === "enumerate") {
            let inner = env.body;
            const opt = readOptArg(inner, 0);
            if (opt) inner = inner.slice(opt.nextPos);
            blocks.push(renderListItems(inner, envName === "itemize" ? 1 : 2, 0, ctx));
            continue;
          }
          if (envName === "mictoinfo" || envName === "techNote" || envName === "mictowarn" || envName === "techWarn" || envName === "mictoalert" || envName === "techAlert") {
            const titleArg = readBraceArg(env.body, 0);
            const title = titleArg ? titleArg.value : "";
            const content = titleArg ? env.body.slice(titleArg.nextPos) : env.body;
            const kind = envName === "mictoalert" || envName === "techAlert" ? "alert" : envName === "mictowarn" || envName === "techWarn" ? "warn" : "info";
            blocks.push(renderCalloutBox(kind, title, content, ctx));
            continue;
          }
          if (envName === "mictometa") {
            ctx.tableCount++;
            const metaSpec = "|P{0.18\\textwidth}|L|P{0.16\\textwidth}|P{0.24\\textwidth}|";
            blocks.push(renderLatexTable(metaSpec, env.body, ctx, Math.max(19, baseHalfPt - 2), true));
            blocks.push(makeParagraph("", { spaceBefore: 0, spaceAfter: 80 }));
            continue;
          }
          if (envName === "table" || envName === "table*") {
            let inner = env.body;
            const posOpt = readOptArg(inner, 0);
            if (posOpt) inner = inner.slice(posOpt.nextPos);
            const capIdx = inner.indexOf("\\caption");
            if (capIdx !== -1) {
              const capArg = readBraceArg(inner, capIdx + "\\caption".length);
              if (capArg) {
                ctx.tableCount++;
                const labelRun = makeTextRun(`Table ${ctx.tableCount}`, { bold: true }, baseHalfPt);
                const { xml: capRuns } = renderInlineRuns(capArg.value, { italic: true }, baseHalfPt);
                blocks.push(
                  makeParagraph(labelRun, { spaceBefore: 120, spaceAfter: 20, keepNext: true }),
                  makeParagraph(capRuns, { spaceBefore: 0, spaceAfter: 80, keepNext: true })
                );
              }
            }
            const tabMatch = inner.match(/\\begin\{(tabularx|tabular|longtable)\}/);
            if (tabMatch && tabMatch.index !== void 0) {
              const tabEnvName = tabMatch[1];
              const tabBody = readEnvironmentBody(
                inner,
                tabMatch.index + tabMatch[0].length,
                tabEnvName
              );
              if (tabBody) {
                let ptr = 0;
                if (tabEnvName === "tabularx") {
                  const wArg = readBraceArg(tabBody.body, ptr);
                  if (wArg) ptr = wArg.nextPos;
                }
                const specArg = readBraceArg(tabBody.body, ptr);
                if (specArg) {
                  const tblFont = /\\footnotesize\b/.test(inner) ? Math.max(19, baseHalfPt - 2) : Math.max(20, baseHalfPt - 2);
                  blocks.push(
                    renderLatexTable(specArg.value, tabBody.body.slice(specArg.nextPos), ctx, tblFont)
                  );
                  blocks.push(makeParagraph("", { spaceBefore: 0, spaceAfter: 100 }));
                }
              }
            }
            continue;
          }
          if (envName === "tabularx" || envName === "tabular" || envName === "longtable") {
            ctx.tableCount++;
            let ptr = 0;
            if (envName === "tabularx") {
              const wArg = readBraceArg(env.body, ptr);
              if (wArg) ptr = wArg.nextPos;
            }
            const specArg = readBraceArg(env.body, ptr);
            if (specArg) {
              blocks.push(
                renderLatexTable(
                  specArg.value,
                  env.body.slice(specArg.nextPos),
                  ctx,
                  Math.max(18, baseHalfPt - 2)
                )
              );
              blocks.push(makeParagraph("", { spaceBefore: 0, spaceAfter: 100 }));
            }
            continue;
          }
          if (envName === "lstlisting") {
            let inner = env.body;
            let caption;
            const opt = readOptArg(inner, 0);
            if (opt) {
              const capMatch = opt.value.match(/caption\s*=\s*(?:\{([^}]*)\}|([^,\]]+))/);
              caption = (capMatch?.[1] ?? capMatch?.[2])?.trim();
              inner = inner.slice(opt.nextPos);
            }
            blocks.push(renderCodeListing(caption, inner, ctx));
            continue;
          }
          if (envName === "apareferences") {
            const entries = env.body.split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean);
            for (const entry of entries) {
              const { xml } = renderInlineRuns(entry, {}, baseHalfPt);
              if (xml) {
                blocks.push(
                  makeParagraph(xml, {
                    align: "both",
                    leftIndent: 720,
                    hangingIndent: 720,
                    spaceBefore: 0,
                    spaceAfter: 120,
                    lineSpacing: 240
                  })
                );
              }
            }
            continue;
          }
          if (envName === "figure" || envName === "figure*") {
            let inner = env.body;
            const posOpt = readOptArg(inner, 0);
            if (posOpt) inner = inner.slice(posOpt.nextPos);
            ctx.figureCount++;
            const capIdx = inner.indexOf("\\caption");
            if (capIdx !== -1) {
              const capArg = readBraceArg(inner, capIdx + "\\caption".length);
              if (capArg) {
                const labelRun = makeTextRun(`Figure ${ctx.figureCount}`, { bold: true }, baseHalfPt);
                const { xml: capRuns } = renderInlineRuns(capArg.value, { italic: true }, baseHalfPt);
                blocks.push(
                  makeParagraph(labelRun, { spaceBefore: 120, spaceAfter: 20, keepNext: true }),
                  makeParagraph(capRuns, { spaceBefore: 0, spaceAfter: 80, keepNext: true })
                );
              }
            }
            let embedded = false;
            const imgIdx = inner.indexOf("\\includegraphics");
            if (imgIdx !== -1) {
              let p3 = imgIdx + "\\includegraphics".length;
              const opt = readOptArg(inner, p3);
              if (opt) p3 = opt.nextPos;
              const pathArg = readBraceArg(inner, p3);
              if (pathArg) {
                const rawName = pathArg.value.trim();
                const candidates = [
                  path9.resolve(ctx.texDir, rawName),
                  path9.resolve(ctx.assetsDir, rawName),
                  path9.resolve(ctx.texDir, `${rawName}.png`),
                  path9.resolve(ctx.assetsDir, `${rawName}.png`)
                ];
                const found = candidates.find((c) => fs7.existsSync(c));
                if (found) {
                  const data = await fsp5.readFile(found);
                  const ext = path9.extname(found).slice(1).toLowerCase() || "png";
                  const dims = readImageDimensions(data, ext);
                  const relId = `rIdImg${ctx.media.length + 1}`;
                  const mediaName = `figure-${ctx.figureCount}.${ext}`;
                  ctx.media.push({
                    relId,
                    fileName: mediaName,
                    ext,
                    data,
                    widthPx: dims.width,
                    heightPx: dims.height
                  });
                  const maxW = Math.round(ctx.contentWidthTwips * 635 * 0.92);
                  const h = Math.round(maxW * dims.height / Math.max(1, dims.width));
                  blocks.push(
                    makeInlineImageParagraph(relId, ctx.nextDrawingId++, mediaName, maxW, h)
                  );
                  embedded = true;
                }
              }
            }
            if (!embedded && inner.includes("\\begin{tikzpicture}")) {
              const tkStart = inner.indexOf("\\begin{tikzpicture}");
              const tkEnv = readEnvironmentBody(
                inner,
                tkStart + "\\begin{tikzpicture}".length,
                "tikzpicture"
              );
              if (tkEnv) {
                const fullTikz = inner.slice(tkStart, tkEnv.nextPos);
                const png = await renderTikzSnippetToPng(fullTikz, ctx);
                if (png) {
                  const dims = readImageDimensions(png, "png");
                  const relId = `rIdImg${ctx.media.length + 1}`;
                  const mediaName = `diagram-${ctx.figureCount}.png`;
                  ctx.media.push({
                    relId,
                    fileName: mediaName,
                    ext: "png",
                    data: png,
                    widthPx: dims.width,
                    heightPx: dims.height
                  });
                  const maxW = Math.round(ctx.contentWidthTwips * 635 * 0.94);
                  const h = Math.round(maxW * dims.height / Math.max(1, dims.width));
                  blocks.push(
                    makeInlineImageParagraph(relId, ctx.nextDrawingId++, mediaName, maxW, h)
                  );
                  embedded = true;
                }
              }
            }
            if (!embedded) {
              blocks.push(
                renderCalloutBox(
                  "info",
                  `Figure ${ctx.figureCount}`,
                  "[Diagram / Figure placeholder \u2014 compile with pdflatex or insert diagram image here.]",
                  ctx
                )
              );
            }
            continue;
          }
          if (envName === "center") {
            const innerChunks = env.body.split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean);
            for (const chunk of innerChunks) {
              const pXml = renderPlainParagraph(chunk, ctx, { align: "center", firstLineIndent: 0 });
              if (pXml) blocks.push(pXml);
            }
            continue;
          }
          if (envName === "singlespace") {
            const innerXml2 = await parseBodyToWordXml(env.body, ctx);
            blocks.push(innerXml2);
            continue;
          }
          if (envName === "minipage") {
            let ptr = 0;
            const posOpt = readOptArg(env.body, ptr);
            if (posOpt) ptr = posOpt.nextPos;
            const wArg = readBraceArg(env.body, ptr);
            if (wArg) ptr = wArg.nextPos;
            const innerXml2 = await parseBodyToWordXml(env.body.slice(ptr), ctx);
            blocks.push(innerXml2);
            continue;
          }
          if (envName === "tcolorbox") {
            let inner = env.body;
            let boxTitle = "";
            const opt = readOptArg(inner, 0);
            if (opt) {
              const tm = opt.value.match(/title\s*=\s*(?:\{([^}]*)\}|([^,\]]+))/);
              boxTitle = (tm?.[1] ?? tm?.[2] ?? "").trim();
              inner = inner.slice(opt.nextPos);
            }
            blocks.push(renderCalloutBox("info", boxTitle || "Note", inner, ctx));
            continue;
          }
          const innerXml = await parseBodyToWordXml(env.body, ctx);
          blocks.push(innerXml);
          continue;
        }
      }
    }
    const cmdMatch = bodyTex.slice(i + 1).match(/^([a-zA-Z@]+)(\*?)/);
    if (!cmdMatch) {
      textBuffer += bodyTex[i];
      i++;
      continue;
    }
    const cmd = cmdMatch[1];
    const starred = cmdMatch[2] === "*";
    const afterCmd = i + 1 + cmdMatch[0].length;
    if (cmd === "thispagestyle") {
      const arg = readBraceArg(bodyTex, afterCmd);
      if (arg) {
        if (arg.value.trim() === "mictocover") {
          ctx.meta.suppressFirstPageNum = true;
        }
        i = arg.nextPos;
        continue;
      }
    }
    if (cmd === "mictocover") {
      const args = [];
      let p3 = afterCmd;
      for (let a = 0; a < 7; a++) {
        const res = readBraceArg(bodyTex, p3);
        if (!res) break;
        args.push(res.value);
        p3 = res.nextPos;
      }
      if (args.length === 7) {
        flushParagraphs();
        ctx.meta.suppressFirstPageNum = true;
        const [docType, mainTitle, subtitle, preparedBy, submittedTo, dateStr, codeStr] = args;
        const { xml: typeXml } = renderInlineRuns(
          docType,
          { bold: true, color: COLORS.MictoBlue, uppercase: true },
          Math.max(18, baseHalfPt - 2)
        );
        const { xml: titleXml } = renderInlineRuns(
          mainTitle,
          { bold: true, color: COLORS.MictoBlueDark },
          36
        );
        const { xml: subXml } = renderInlineRuns(
          subtitle,
          { color: COLORS.TextMuted },
          24
        );
        const { xml: prepXml } = renderInlineRuns(preparedBy, {}, baseHalfPt);
        const { xml: submXml } = renderInlineRuns(submittedTo, {}, baseHalfPt);
        const { xml: dateXml } = renderInlineRuns(`\\textbf{Date:} ${dateStr}`, {}, baseHalfPt);
        blocks.push(
          makeParagraph(typeXml, {
            align: "center",
            spaceBefore: 720,
            spaceAfter: 240,
            bottomBorder: { color: COLORS.MictoBlue, sz: 12 }
          }),
          makeParagraph(titleXml, { align: "center", spaceBefore: 240, spaceAfter: 160, lineSpacing: 260 }),
          makeParagraph(subXml, {
            align: "center",
            spaceBefore: 0,
            spaceAfter: 600,
            bottomBorder: { color: COLORS.RuleGray, sz: 6 }
          }),
          makeParagraph(makeTextRun("Prepared by:", { bold: true }, baseHalfPt), {
            align: "center",
            spaceBefore: 480,
            spaceAfter: 40
          }),
          makeParagraph(prepXml, { align: "center", spaceBefore: 0, spaceAfter: 360, lineSpacing: 260 }),
          makeParagraph(makeTextRun("Submitted to:", { bold: true }, baseHalfPt), {
            align: "center",
            spaceBefore: 120,
            spaceAfter: 40
          }),
          makeParagraph(submXml, { align: "center", spaceBefore: 0, spaceAfter: 440, lineSpacing: 260 }),
          makeParagraph(dateXml, { align: "center", spaceBefore: 120, spaceAfter: 80 })
        );
        if (codeStr.trim()) {
          const { xml: codeXml } = renderInlineRuns(
            `\\textbf{Document Control No.:} ${codeStr}`,
            { color: COLORS.TextMuted },
            Math.max(18, baseHalfPt - 2)
          );
          blocks.push(makeParagraph(codeXml, { align: "center", spaceBefore: 0, spaceAfter: 0 }));
        }
        blocks.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
        i = p3;
        continue;
      }
    }
    if (cmd === "mictotitleblock") {
      const a1 = readBraceArg(bodyTex, afterCmd);
      const a2 = a1 ? readBraceArg(bodyTex, a1.nextPos) : null;
      const a3 = a2 ? readBraceArg(bodyTex, a2.nextPos) : null;
      if (a1 && a2 && a3) {
        flushParagraphs();
        const { xml: catXml } = renderInlineRuns(
          a1.value,
          { bold: true, color: COLORS.MictoBlue, uppercase: true },
          18
        );
        const { xml: titleXml } = renderInlineRuns(
          a2.value,
          { bold: true, color: COLORS.MictoBlueDark },
          30
        );
        blocks.push(
          makeParagraph(catXml, {
            spaceBefore: 0,
            spaceAfter: 60,
            topBorder: { color: COLORS.MictoBlue, sz: 12 }
          })
        );
        if (a3.value.trim()) {
          const { xml: subXml } = renderInlineRuns(a3.value, { color: COLORS.TextMuted }, baseHalfPt);
          blocks.push(
            makeParagraph(titleXml, { spaceBefore: 0, spaceAfter: 60, lineSpacing: 252 }),
            makeParagraph(subXml, {
              spaceBefore: 0,
              spaceAfter: 160,
              bottomBorder: { color: COLORS.RuleGray, sz: 6 }
            })
          );
        } else {
          blocks.push(
            makeParagraph(titleXml, {
              spaceBefore: 0,
              spaceAfter: 160,
              bottomBorder: { color: COLORS.RuleGray, sz: 6 }
            })
          );
        }
        i = a3.nextPos;
        continue;
      }
    }
    if (cmd === "mictomemoblock") {
      const args = [];
      let p3 = afterCmd;
      for (let a = 0; a < 6; a++) {
        const res = readBraceArg(bodyTex, p3);
        if (!res) break;
        args.push(res.value);
        p3 = res.nextPos;
      }
      if (args.length === 6) {
        flushParagraphs();
        const [memoNo, to, thru, from, dateStr, subject] = args;
        blocks.push(
          makeParagraph(
            makeTextRun("MEMORANDUM", { bold: true, color: COLORS.MictoBlueDark }, 26),
            { align: "center", spaceBefore: 0, spaceAfter: 40 }
          )
        );
        if (memoNo.trim()) {
          const { xml: noXml } = renderInlineRuns(
            memoNo,
            { bold: true, color: COLORS.MictoBlue },
            Math.max(18, baseHalfPt - 2)
          );
          blocks.push(makeParagraph(noXml, { align: "center", spaceBefore: 0, spaceAfter: 140 }));
        }
        const memoRows = [
          `\\textbf{TO} & : & ${to} \\\\`
        ];
        if (thru.trim()) {
          memoRows.push(`\\textbf{THRU} & : & ${thru} \\\\`);
        }
        memoRows.push(
          `\\textbf{FROM} & : & ${from} \\\\`,
          `\\textbf{DATE} & : & ${dateStr} \\\\`,
          `\\textbf{SUBJECT} & : & \\textbf{${subject}} \\\\`
        );
        blocks.push(
          renderLatexTable("P{2.2cm}P{0.4cm}L", memoRows.join("\n"), ctx, baseHalfPt, false),
          makeParagraph("", {
            spaceBefore: 40,
            spaceAfter: 160,
            bottomBorder: { color: COLORS.MictoBlue, sz: 10 }
          })
        );
        i = p3;
        continue;
      }
    }
    if (cmd === "printmictocontents" || cmd === "tableofcontents") {
      flushParagraphs();
      const tocEntries = [];
      let secN = 0;
      let subN = 0;
      const headingRe = /\\(section|unnumberedsection|subsection|unnumberedsubsection)(\*?)\s*\{([^{}]+)\}/g;
      for (const m of bodyTex.matchAll(headingRe)) {
        const hCmd = m[1];
        const isStar = m[2] === "*";
        const rawTitle = m[3].trim();
        if (hCmd === "section" || hCmd === "unnumberedsection") {
          let label = rawTitle;
          if (hCmd === "section" && !isStar) {
            secN++;
            subN = 0;
            label = `${toRoman(secN)}.  ${rawTitle}`;
          }
          const { xml } = renderInlineRuns(label, { bold: true }, baseHalfPt);
          tocEntries.push(makeParagraph(xml, { spaceBefore: 60, spaceAfter: 40, lineSpacing: 240 }));
        } else {
          let label = rawTitle;
          if (hCmd === "subsection" && !isStar) {
            subN++;
            label = `${toAlpha(subN)}.  ${rawTitle}`;
          }
          const { xml } = renderInlineRuns(label, {}, Math.max(19, baseHalfPt - 1));
          tocEntries.push(
            makeParagraph(xml, { leftIndent: 540, spaceBefore: 0, spaceAfter: 30, lineSpacing: 240 })
          );
        }
      }
      blocks.push(
        makeParagraph(
          makeTextRun("TABLE OF CONTENTS", { bold: true, color: COLORS.MictoBlueDark }, baseHalfPt + 2),
          { align: "center", spaceBefore: 0, spaceAfter: 200, keepNext: true }
        ),
        ...tocEntries.length > 0 ? tocEntries : [
          makeParagraph(
            makeTextRun("(Sections will appear here)", { italic: true, color: COLORS.TextMuted }, baseHalfPt),
            { spaceBefore: 0, spaceAfter: 120 }
          )
        ],
        '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'
      );
      i = afterCmd;
      continue;
    }
    if (cmd === "section" || cmd === "unnumberedsection") {
      const arg = readBraceArg(bodyTex, afterCmd);
      if (arg) {
        flushParagraphs();
        const isNumbered = cmd === "section" && !starred;
        let headingText = arg.value.trim();
        if (isNumbered) {
          ctx.sectionCount++;
          ctx.subsectionCount = 0;
          headingText = `${toRoman(ctx.sectionCount)}.  ${headingText}`;
        }
        const isReportOrCompact = ctx.meta.mode === "report" || ctx.meta.mode === "compact";
        const { xml } = renderInlineRuns(
          headingText,
          {
            bold: true,
            uppercase: true,
            color: isReportOrCompact ? COLORS.MictoBlueDark : COLORS.black
          },
          baseHalfPt
        );
        blocks.push(
          makeParagraph(xml, {
            styleId: "Heading1",
            align: isReportOrCompact ? "left" : "center",
            spaceBefore: ctx.meta.mode === "compact" ? 200 : 280,
            spaceAfter: ctx.meta.mode === "compact" ? 80 : 120,
            keepNext: true,
            pageBreakBefore: ctx.meta.sectionBreaks && ctx.sectionCount > 1
          })
        );
        i = arg.nextPos;
        continue;
      }
    }
    if (cmd === "subsection" || cmd === "unnumberedsubsection") {
      const arg = readBraceArg(bodyTex, afterCmd);
      if (arg) {
        flushParagraphs();
        const isNumbered = cmd === "subsection" && !starred;
        let headingText = arg.value.trim();
        if (isNumbered) {
          ctx.subsectionCount++;
          headingText = `${toAlpha(ctx.subsectionCount)}.  ${headingText}`;
        }
        const { xml } = renderInlineRuns(headingText, { bold: true }, baseHalfPt);
        blocks.push(
          makeParagraph(xml, {
            styleId: "Heading2",
            spaceBefore: ctx.meta.mode === "compact" ? 140 : 200,
            spaceAfter: 80,
            keepNext: true
          })
        );
        i = arg.nextPos;
        continue;
      }
    }
    if (cmd === "subsubsection") {
      const arg = readBraceArg(bodyTex, afterCmd);
      if (arg) {
        flushParagraphs();
        const { xml } = renderInlineRuns(arg.value.trim(), { bold: true, italic: true }, baseHalfPt);
        blocks.push(
          makeParagraph(xml, {
            styleId: "Heading3",
            spaceBefore: 120,
            spaceAfter: 40,
            keepNext: true
          })
        );
        i = arg.nextPos;
        continue;
      }
    }
    if (cmd === "mictosignatory") {
      const args = [];
      let p3 = afterCmd;
      for (let a = 0; a < 4; a++) {
        const res = readBraceArg(bodyTex, p3);
        if (!res) break;
        args.push(res.value);
        p3 = res.nextPos;
      }
      if (args.length === 4) {
        flushParagraphs();
        const leftW = Math.round(ctx.contentWidthTwips * 0.52);
        const rightW = ctx.contentWidthTwips - leftW;
        const cell = renderSignatoryCell(args[0], args[1], args[2], args[3], leftW, ctx);
        const spacer = `<w:tc><w:tcPr><w:tcW w:w="${rightW}" w:type="dxa"/></w:tcPr><w:p/></w:tc>`;
        blocks.push(renderBorderlessTable([leftW, rightW], `${cell}${spacer}`, ctx.contentWidthTwips));
        i = p3;
        continue;
      }
    }
    if (cmd === "mictosignatorypair") {
      const args = [];
      let p3 = afterCmd;
      for (let a = 0; a < 8; a++) {
        const res = readBraceArg(bodyTex, p3);
        if (!res) break;
        args.push(res.value);
        p3 = res.nextPos;
      }
      if (args.length === 8) {
        flushParagraphs();
        const colW = Math.round(ctx.contentWidthTwips * 0.47);
        const gapW = ctx.contentWidthTwips - colW * 2;
        const leftCell = renderSignatoryCell(args[0], args[1], args[2], args[3], colW, ctx);
        const gapCell = `<w:tc><w:tcPr><w:tcW w:w="${gapW}" w:type="dxa"/></w:tcPr><w:p/></w:tc>`;
        const rightCell = renderSignatoryCell(args[4], args[5], args[6], args[7], colW, ctx);
        blocks.push(
          renderBorderlessTable(
            [colW, gapW, colW],
            `${leftCell}${gapCell}${rightCell}`,
            ctx.contentWidthTwips
          )
        );
        i = p3;
        continue;
      }
    }
    if (cmd === "clearpage" || cmd === "newpage") {
      flushParagraphs();
      const last = blocks[blocks.length - 1] ?? "";
      if (!last.includes('<w:br w:type="page"/>')) {
        blocks.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
      }
      i = afterCmd;
      continue;
    }
    if (cmd === "note") {
      const arg = readBraceArg(bodyTex, afterCmd);
      if (arg) {
        flushParagraphs();
        const { xml } = renderInlineRuns(
          arg.value,
          { italic: true, color: COLORS.TextMuted },
          Math.max(18, baseHalfPt - 2)
        );
        blocks.push(makeParagraph(xml, { spaceBefore: 40, spaceAfter: 120, lineSpacing: 252 }));
        i = arg.nextPos;
        continue;
      }
    }
    if (cmd === "vspace") {
      const arg = readBraceArg(bodyTex, afterCmd);
      if (arg) {
        flushParagraphs();
        i = arg.nextPos;
        continue;
      }
    }
    textBuffer += bodyTex.slice(i, afterCmd);
    i = afterCmd;
  }
  flushParagraphs();
  return blocks.join("\n");
}
function makeAnchoredBannerRun(relId, drawingId, name, widthEmu, heightEmu, posYEmu) {
  return `<w:r>
    <w:drawing>
      <wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="251658240" behindDoc="1" locked="0" layoutInCell="1" allowOverlap="1">
        <wp:simplePos x="0" y="0"/>
        <wp:positionH relativeFrom="page"><wp:posOffset>${BANNER_X_EMU}</wp:posOffset></wp:positionH>
        <wp:positionV relativeFrom="page"><wp:posOffset>${posYEmu}</wp:posOffset></wp:positionV>
        <wp:extent cx="${widthEmu}" cy="${heightEmu}"/>
        <wp:effectExtent l="0" t="0" r="0" b="0"/>
        <wp:wrapNone/>
        <wp:docPr id="${drawingId}" name="${escapeXml(name)}"/>
        <wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>
        <a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
          <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
            <pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
              <pic:nvPicPr>
                <pic:cNvPr id="${drawingId}" name="${escapeXml(name)}"/>
                <pic:cNvPicPr/>
              </pic:nvPicPr>
              <pic:blipFill>
                <a:blip r:embed="${relId}"/>
                <a:stretch><a:fillRect/></a:stretch>
              </pic:blipFill>
              <pic:spPr>
                <a:xfrm><a:off x="0" y="0"/><a:ext cx="${widthEmu}" cy="${heightEmu}"/></a:xfrm>
                <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
              </pic:spPr>
            </pic:pic>
          </a:graphicData>
        </a:graphic>
      </wp:anchor>
    </w:drawing>
  </w:r>`;
}
function buildHeaderXml(headerHeightEmu) {
  const bannerRun = headerHeightEmu !== null ? makeAnchoredBannerRun(
    "rIdHeader",
    9001,
    "MICTO Header Banner",
    BANNER_WIDTH_EMU,
    headerHeightEmu,
    BANNER_MARGIN_EMU
  ) : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
  <w:p><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr>${bannerRun}</w:p>
</w:hdr>`;
}
function buildFooterXml(footerHeightEmu, docCode, includePageNumbers, contentWidthTwips) {
  const bannerRun = footerHeightEmu !== null ? makeAnchoredBannerRun(
    "rIdFooter",
    includePageNumbers ? 9002 : 9003,
    "MICTO Footer Banner",
    BANNER_WIDTH_EMU,
    footerHeightEmu,
    A4_HEIGHT_EMU - BANNER_MARGIN_EMU - footerHeightEmu
  ) : "";
  const mutedProps = makeRunProps({ color: COLORS.TextMuted }, 17);
  const codeRun = docCode ? `<w:r>${mutedProps}<w:t>${escapeXml(docCode)}</w:t></w:r>` : "";
  const pageNumRuns = includePageNumbers ? `<w:r><w:tab/></w:r>
      <w:r>${mutedProps}<w:t xml:space="preserve">Page </w:t></w:r>
      <w:r>${mutedProps}<w:fldChar w:fldCharType="begin"/></w:r>
      <w:r>${mutedProps}<w:instrText xml:space="preserve"> PAGE </w:instrText></w:r>
      <w:r>${mutedProps}<w:fldChar w:fldCharType="separate"/></w:r>
      <w:r>${mutedProps}<w:t>1</w:t></w:r>
      <w:r>${mutedProps}<w:fldChar w:fldCharType="end"/></w:r>
      <w:r>${mutedProps}<w:t xml:space="preserve"> of </w:t></w:r>
      <w:r>${mutedProps}<w:fldChar w:fldCharType="begin"/></w:r>
      <w:r>${mutedProps}<w:instrText xml:space="preserve"> NUMPAGES </w:instrText></w:r>
      <w:r>${mutedProps}<w:fldChar w:fldCharType="separate"/></w:r>
      <w:r>${mutedProps}<w:t>1</w:t></w:r>
      <w:r>${mutedProps}<w:fldChar w:fldCharType="end"/></w:r>` : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
  <w:p>
    <w:pPr>
      <w:tabs><w:tab w:val="right" w:pos="${contentWidthTwips}"/></w:tabs>
      <w:spacing w:before="0" w:after="0"/>
    </w:pPr>
    ${bannerRun}${codeRun}${pageNumRuns}
  </w:p>
</w:ftr>`;
}
function buildStylesXml(fontSizePt) {
  const halfPt = fontSizePt * 2;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="${FONT_SANS}" w:hAnsi="${FONT_SANS}" w:eastAsia="${FONT_SANS}" w:cs="${FONT_SANS}"/>
        <w:sz w:val="${halfPt}"/>
        <w:szCs w:val="${halfPt}"/>
      </w:rPr>
    </w:rPrDefault>
    <w:pPrDefault>
      <w:pPr/>
    </w:pPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:qFormat/>
    <w:rPr>
      <w:rFonts w:ascii="${FONT_SANS}" w:hAnsi="${FONT_SANS}" w:eastAsia="${FONT_SANS}" w:cs="${FONT_SANS}"/>
      <w:sz w:val="${halfPt}"/>
      <w:szCs w:val="${halfPt}"/>
    </w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/>
    <w:basedOn w:val="Normal"/>
    <w:next w:val="Normal"/>
    <w:qFormat/>
    <w:pPr><w:outlineLvl w:val="0"/></w:pPr>
    <w:rPr><w:b/><w:bCs/><w:color w:val="${COLORS.MictoBlueDark}"/><w:sz w:val="${halfPt}"/><w:szCs w:val="${halfPt}"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading2">
    <w:name w:val="heading 2"/>
    <w:basedOn w:val="Normal"/>
    <w:next w:val="Normal"/>
    <w:qFormat/>
    <w:pPr><w:outlineLvl w:val="1"/></w:pPr>
    <w:rPr><w:b/><w:bCs/><w:sz w:val="${halfPt}"/><w:szCs w:val="${halfPt}"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading3">
    <w:name w:val="heading 3"/>
    <w:basedOn w:val="Normal"/>
    <w:next w:val="Normal"/>
    <w:qFormat/>
    <w:pPr><w:outlineLvl w:val="2"/></w:pPr>
    <w:rPr><w:b/><w:bCs/><w:i/><w:iCs/><w:sz w:val="${halfPt}"/><w:szCs w:val="${halfPt}"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="ListParagraph">
    <w:name w:val="List Paragraph"/>
    <w:basedOn w:val="Normal"/>
    <w:qFormat/>
  </w:style>
</w:styles>`;
}
function buildNumberingXml() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:abstractNum w:abstractNumId="0">
    <w:multiLevelType w:val="hybridMultilevel"/>
    <w:lvl w:ilvl="0">
      <w:start w:val="1"/>
      <w:numFmt w:val="bullet"/>
      <w:lvlText w:val="\u2022"/>
      <w:lvlJc w:val="left"/>
      <w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr>
      <w:rPr><w:rFonts w:ascii="${FONT_SANS}" w:hAnsi="${FONT_SANS}"/></w:rPr>
    </w:lvl>
    <w:lvl w:ilvl="1">
      <w:start w:val="1"/>
      <w:numFmt w:val="bullet"/>
      <w:lvlText w:val="\u25E6"/>
      <w:lvlJc w:val="left"/>
      <w:pPr><w:ind w:left="1440" w:hanging="360"/></w:pPr>
      <w:rPr><w:rFonts w:ascii="${FONT_SANS}" w:hAnsi="${FONT_SANS}"/></w:rPr>
    </w:lvl>
    <w:lvl w:ilvl="2">
      <w:start w:val="1"/>
      <w:numFmt w:val="bullet"/>
      <w:lvlText w:val="\u25AA"/>
      <w:lvlJc w:val="left"/>
      <w:pPr><w:ind w:left="2160" w:hanging="360"/></w:pPr>
      <w:rPr><w:rFonts w:ascii="${FONT_SANS}" w:hAnsi="${FONT_SANS}"/></w:rPr>
    </w:lvl>
  </w:abstractNum>
  <w:abstractNum w:abstractNumId="1">
    <w:multiLevelType w:val="hybridMultilevel"/>
    <w:lvl w:ilvl="0">
      <w:start w:val="1"/>
      <w:numFmt w:val="decimal"/>
      <w:lvlText w:val="%1."/>
      <w:lvlJc w:val="left"/>
      <w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr>
    </w:lvl>
    <w:lvl w:ilvl="1">
      <w:start w:val="1"/>
      <w:numFmt w:val="lowerLetter"/>
      <w:lvlText w:val="%2."/>
      <w:lvlJc w:val="left"/>
      <w:pPr><w:ind w:left="1440" w:hanging="360"/></w:pPr>
    </w:lvl>
    <w:lvl w:ilvl="2">
      <w:start w:val="1"/>
      <w:numFmt w:val="lowerRoman"/>
      <w:lvlText w:val="%3."/>
      <w:lvlJc w:val="left"/>
      <w:pPr><w:ind w:left="2160" w:hanging="360"/></w:pPr>
    </w:lvl>
  </w:abstractNum>
  <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
  <w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>
</w:numbering>`;
}
async function convertTexToNativeDocx(options) {
  const resolvedTex = path9.resolve(options.texPath);
  const resolvedOut = path9.resolve(options.outputPath);
  if (!fs7.existsSync(resolvedTex)) {
    throw new Error(`TeX file not found: ${resolvedTex}`);
  }
  const rawTex = await fsp5.readFile(resolvedTex, "utf8");
  const cleanedTex = stripCommentsPreservingListings(rawTex);
  const meta = parsePreamble(cleanedTex);
  const docStartMatch = cleanedTex.match(/\\begin\{document\}/);
  const docEndIdx = cleanedTex.lastIndexOf("\\end{document}");
  const bodyTex = docStartMatch && docStartMatch.index !== void 0 ? cleanedTex.slice(
    docStartMatch.index + docStartMatch[0].length,
    docEndIdx !== -1 ? docEndIdx : void 0
  ) : cleanedTex;
  const isCompact = meta.mode === "compact";
  const marginLR = isCompact ? 1123 : 1440;
  const marginTop = isCompact ? 2131 : 2232;
  const marginBottom = isCompact ? 1613 : 1699;
  const contentWidthTwips = A4_WIDTH_TWIPS - marginLR * 2;
  const ctx = {
    meta,
    texDir: path9.dirname(resolvedTex),
    assetsDir: path9.resolve(options.assetsDir),
    stylesDir: path9.resolve(options.stylesDir),
    contentWidthTwips,
    sectionCount: 0,
    subsectionCount: 0,
    tableCount: 0,
    figureCount: 0,
    listingCount: 0,
    nextDrawingId: 100,
    media: []
  };
  const bodyXml = await parseBodyToWordXml(bodyTex, ctx);
  let headerPng = null;
  let footerPng = null;
  let headerHeightEmu = null;
  let footerHeightEmu = null;
  if (meta.letterhead) {
    const hPath = path9.join(ctx.assetsDir, "header.png");
    const fPath = path9.join(ctx.assetsDir, "footer.png");
    if (fs7.existsSync(hPath)) {
      headerPng = await fsp5.readFile(hPath);
      const dims = readImageDimensions(headerPng, "png");
      headerHeightEmu = Math.round(BANNER_WIDTH_EMU * dims.height / Math.max(1, dims.width));
    }
    if (fs7.existsSync(fPath)) {
      footerPng = await fsp5.readFile(fPath);
      const dims = readImageDimensions(footerPng, "png");
      footerHeightEmu = Math.round(BANNER_WIDTH_EMU * dims.height / Math.max(1, dims.width));
    }
  }
  const sectPrRefs = [
    '<w:headerReference w:type="default" r:id="rIdHdr1"/>',
    '<w:footerReference w:type="default" r:id="rIdFtr1"/>'
  ];
  if (meta.suppressFirstPageNum) {
    sectPrRefs.push(
      '<w:headerReference w:type="first" r:id="rIdHdr1"/>',
      '<w:footerReference w:type="first" r:id="rIdFtr2"/>'
    );
  }
  const safeBodyXml = bodyXml.trimEnd().endsWith("</w:p>") ? bodyXml : `${bodyXml}
<w:p/>`;
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
  <w:body>
${safeBodyXml}
    <w:sectPr>
      ${sectPrRefs.join("\n      ")}
      <w:pgSz w:w="${A4_WIDTH_TWIPS}" w:h="${A4_HEIGHT_TWIPS}"/>
      <w:pgMar w:top="${marginTop}" w:right="${marginLR}" w:bottom="${marginBottom}" w:left="${marginLR}" w:header="284" w:footer="1190" w:gutter="0"/>
      ${meta.suppressFirstPageNum ? "<w:titlePg/>" : ""}
    </w:sectPr>
  </w:body>
</w:document>`;
  const docRels = [
    '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>',
    '<Relationship Id="rIdNumbering" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>',
    '<Relationship Id="rIdSettings" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>',
    '<Relationship Id="rIdHdr1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>',
    '<Relationship Id="rIdFtr1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>'
  ];
  if (meta.suppressFirstPageNum) {
    docRels.push(
      '<Relationship Id="rIdFtr2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer2.xml"/>'
    );
  }
  for (const m of ctx.media) {
    docRels.push(
      `<Relationship Id="${m.relId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${m.fileName}"/>`
    );
  }
  const extraExts = new Set(ctx.media.map((m) => m.ext));
  const imageDefaults = [
    '<Default Extension="png" ContentType="image/png"/>',
    ...extraExts.has("jpg") || extraExts.has("jpeg") ? [
      '<Default Extension="jpg" ContentType="image/jpeg"/>',
      '<Default Extension="jpeg" ContentType="image/jpeg"/>'
    ] : []
  ];
  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  ${imageDefaults.join("\n  ")}
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>
  <Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>
  <Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>
  <Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
  ${meta.suppressFirstPageNum ? '<Override PartName="/word/footer2.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' : ""}
</Types>`;
  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;
  const settingsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:compat>
    <w:doNotExpandShiftReturn/>
    <w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/>
  </w:compat>
</w:settings>`;
  const entries = [
    { name: "[Content_Types].xml", data: Buffer.from(contentTypesXml, "utf8"), compress: true },
    { name: "_rels/.rels", data: Buffer.from(rootRelsXml, "utf8"), compress: true },
    { name: "word/document.xml", data: Buffer.from(documentXml, "utf8"), compress: true },
    {
      name: "word/_rels/document.xml.rels",
      data: Buffer.from(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${docRels.join("\n  ")}
</Relationships>`,
        "utf8"
      ),
      compress: true
    },
    { name: "word/styles.xml", data: Buffer.from(buildStylesXml(meta.fontSizePt), "utf8"), compress: true },
    { name: "word/numbering.xml", data: Buffer.from(buildNumberingXml(), "utf8"), compress: true },
    { name: "word/settings.xml", data: Buffer.from(settingsXml, "utf8"), compress: true },
    { name: "word/header1.xml", data: Buffer.from(buildHeaderXml(headerHeightEmu), "utf8"), compress: true },
    {
      name: "word/footer1.xml",
      data: Buffer.from(
        buildFooterXml(footerHeightEmu, meta.docCode, true, contentWidthTwips),
        "utf8"
      ),
      compress: true
    }
  ];
  if (headerPng) {
    entries.push(
      {
        name: "word/_rels/header1.xml.rels",
        data: Buffer.from(
          `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdHeader" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/header.png"/>
</Relationships>`,
          "utf8"
        ),
        compress: true
      },
      { name: "word/media/header.png", data: headerPng, compress: false }
    );
  }
  if (footerPng) {
    const ftrRelXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdFooter" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/footer.png"/>
</Relationships>`;
    entries.push(
      { name: "word/_rels/footer1.xml.rels", data: Buffer.from(ftrRelXml, "utf8"), compress: true },
      { name: "word/media/footer.png", data: footerPng, compress: false }
    );
    if (meta.suppressFirstPageNum) {
      entries.push({
        name: "word/_rels/footer2.xml.rels",
        data: Buffer.from(ftrRelXml, "utf8"),
        compress: true
      });
    }
  }
  if (meta.suppressFirstPageNum) {
    entries.push({
      name: "word/footer2.xml",
      data: Buffer.from(
        buildFooterXml(footerHeightEmu, meta.docCode, false, contentWidthTwips),
        "utf8"
      ),
      compress: true
    });
  }
  for (const m of ctx.media) {
    entries.push({
      name: `word/media/${m.fileName}`,
      data: m.data,
      compress: false
    });
  }
  await fsp5.mkdir(path9.dirname(resolvedOut), { recursive: true });
  await fsp5.writeFile(resolvedOut, createZipBuffer(entries));
  return {
    outputPath: resolvedOut,
    mode: meta.mode,
    sections: ctx.sectionCount,
    tables: ctx.tableCount,
    figures: ctx.figureCount
  };
}

// src/commands/build.ts
async function compileOne(texFile, stylesDir, assetsDir, passes, clean, includeDocx) {
  const relFile = path10.relative(process.cwd(), texFile) || texFile;
  console.log(pc2.bold(`Building ${relFile}...`));
  const result = await compileTexFile({
    texFile,
    stylesDir,
    passes,
    clean,
    onPass(pass, total) {
      console.log(pc2.dim(`  [Pass ${pass}/${total}] pdflatex ${path10.basename(texFile)}`));
    }
  });
  if (!result.success) {
    console.error(
      pc2.red(`  pdfLaTeX failed on pass ${result.passesRun} for ${relFile}:`)
    );
    if (result.errorExcerpt) {
      console.error(pc2.dim(result.errorExcerpt));
    }
    return false;
  }
  const relPdf = path10.relative(process.cwd(), result.pdfPath) || result.pdfPath;
  console.log(pc2.green(`  Built PDF  : ${relPdf}`));
  if (includeDocx) {
    const docxPath = path10.join(
      path10.dirname(texFile),
      `${path10.basename(texFile, path10.extname(texFile))}.docx`
    );
    try {
      const docxResult = await convertTexToNativeDocx({
        texPath: texFile,
        outputPath: docxPath,
        assetsDir,
        stylesDir
      });
      const relDocx = path10.relative(process.cwd(), docxResult.outputPath) || docxResult.outputPath;
      console.log(
        pc2.green(`  Built DOCX : ${relDocx}`) + pc2.dim(` (editable native Word, ${docxResult.sections} section(s), ${docxResult.tables} table(s))`)
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(pc2.red(`  Word (.docx) export failed for ${relFile}: ${message}`));
      return false;
    }
  }
  return true;
}
async function runBuildCommand(fileArg, options) {
  const workspaceRoot = findWorkspaceRoot();
  const kitRoot = getKitRoot();
  const stylesDir = workspaceRoot && fs8.existsSync(path10.join(workspaceRoot, "styles")) ? path10.join(workspaceRoot, "styles") : path10.join(kitRoot, "styles");
  const assetsDir = workspaceRoot && fs8.existsSync(path10.join(workspaceRoot, "assets")) ? path10.join(workspaceRoot, "assets") : path10.join(kitRoot, "assets");
  const passes = options.passes ? Number(options.passes) : 2;
  if (Number.isNaN(passes) || passes < 1 || passes > 5) {
    throw new Error(`Invalid --passes value: ${options.passes} (expected 1-5)`);
  }
  const clean = Boolean(options.clean);
  const includeDocx = options.docx !== false;
  if (options.all || !fileArg) {
    if (!workspaceRoot) {
      throw new Error(
        'Provide a .tex file path or run "micto build --all" inside a MICTO workspace.'
      );
    }
    const files = await findWorkspaceTexFiles(workspaceRoot);
    if (files.length === 0) {
      console.log(pc2.yellow("No .tex files found under docs/."));
      return;
    }
    let failures = 0;
    for (const f of files) {
      const ok2 = await compileOne(f, stylesDir, assetsDir, passes, clean, includeDocx);
      if (!ok2) failures++;
    }
    console.log("");
    if (failures > 0) {
      console.error(
        pc2.red(`Build finished with ${failures} failure(s) out of ${files.length} document(s).`)
      );
      process.exitCode = 1;
    } else {
      console.log(pc2.green(`All ${files.length} document(s) built cleanly.`));
    }
    return;
  }
  const targetFile = path10.resolve(process.cwd(), fileArg);
  const ok = await compileOne(targetFile, stylesDir, assetsDir, passes, clean, includeDocx);
  if (!ok) {
    process.exitCode = 1;
  }
  if (options.watch) {
    console.log(pc2.cyan(`
Watching ${path10.relative(process.cwd(), targetFile)} for changes (Ctrl+C to stop)...`));
    let timer = null;
    let compiling = false;
    fs8.watch(targetFile, () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(async () => {
        if (compiling) return;
        compiling = true;
        try {
          await compileOne(targetFile, stylesDir, assetsDir, passes, clean, includeDocx);
        } finally {
          compiling = false;
        }
      }, 250);
    });
  }
}

// src/commands/doctor.ts
import pc3 from "picocolors";
async function runDoctorCommand() {
  console.log(pc3.bold(`MICTO Docs CLI v${loadPackageVersion()} \u2014 Environment Check
`));
  console.log(`  Kit root       : ${pc3.dim(getKitRoot())}`);
  console.log(`  Workspace root : ${pc3.dim(findWorkspaceRoot() ?? "(not inside a workspace)")}
`);
  const checks = await runDoctorChecks();
  let failed = 0;
  for (const check of checks) {
    const icon = check.ok ? pc3.green("OK  ") : check.optional ? pc3.yellow("OPT ") : pc3.red("FAIL");
    console.log(`  ${icon} ${pc3.bold(check.name)}: ${check.detail}`);
    if (!check.ok && !check.optional) failed++;
  }
  console.log("");
  if (failed > 0) {
    console.error(
      pc3.red(`${failed} check(s) failed. Install MiKTeX (Windows) or TeX Live to compile PDFs.`)
    );
    process.exitCode = 1;
  } else {
    console.log(pc3.green("Environment is ready to compile MICTO LaTeX documents."));
  }
}

// src/commands/export.ts
import fs9 from "fs";
import path11 from "path";
import pc4 from "picocolors";
var VALID_ENGINES = [
  "native",
  "auto",
  "word",
  "pdf2docx",
  "libreoffice"
];
function resolveWorkspaceDirs(targetFile) {
  const workspaceRoot = findWorkspaceRoot(path11.dirname(targetFile));
  const kitRoot = getKitRoot();
  const stylesDir = workspaceRoot && fs9.existsSync(path11.join(workspaceRoot, "styles")) ? path11.join(workspaceRoot, "styles") : path11.join(kitRoot, "styles");
  const assetsDir = workspaceRoot && fs9.existsSync(path11.join(workspaceRoot, "assets")) ? path11.join(workspaceRoot, "assets") : path11.join(kitRoot, "assets");
  return { stylesDir, assetsDir };
}
function defaultDocxPath(sourcePath, exact) {
  const dir = path11.dirname(sourcePath);
  const base = path11.basename(sourcePath, path11.extname(sourcePath));
  return path11.join(dir, exact ? `${base}-exact.docx` : `${base}.docx`);
}
async function runExportCommand(fileArg, options) {
  const exact = Boolean(options.exact);
  const dpi = Number(options.dpi ?? 300);
  if (Number.isNaN(dpi) || dpi < 72 || dpi > 600) {
    throw new Error("--dpi must be a number between 72 and 600.");
  }
  const rawEngine = (options.engine ?? "native").toLowerCase();
  if (!VALID_ENGINES.includes(rawEngine)) {
    throw new Error(
      `Unknown --engine "${options.engine}". Valid options: ${VALID_ENGINES.join(", ")}`
    );
  }
  let targets = [];
  if (options.all) {
    const workspaceRoot = findWorkspaceRoot();
    if (!workspaceRoot) {
      throw new Error("No MICTO workspace found. Run inside a workspace or pass a file path.");
    }
    targets = await findWorkspaceTexFiles(workspaceRoot);
    if (targets.length === 0) {
      console.log(pc4.yellow("No .tex files found under docs/."));
      return;
    }
    if (options.output) {
      throw new Error("Cannot use --output together with --all.");
    }
  } else if (fileArg) {
    targets = [path11.resolve(fileArg)];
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
    const ext = path11.extname(target).toLowerCase();
    const relTarget = path11.relative(process.cwd(), target) || target;
    const { stylesDir, assetsDir } = resolveWorkspaceDirs(target);
    if (!exact && ext === ".tex" && (rawEngine === "native" || rawEngine === "auto")) {
      const outPath2 = options.output ? path11.resolve(options.output) : defaultDocxPath(target, false);
      const relOut2 = path11.relative(process.cwd(), outPath2) || outPath2;
      console.log(pc4.bold(`Exporting ${relOut2} [editable native Word]...`));
      try {
        const res = await convertTexToNativeDocx({
          texPath: target,
          outputPath: outPath2,
          assetsDir,
          stylesDir
        });
        console.log(
          pc4.green(`  [OK] ${relOut2}`) + pc4.dim(
            ` (native editable .docx | mode=${res.mode}, ${res.sections} section(s), ${res.tables} table(s), ${res.figures} figure(s))`
          )
        );
      } catch (err) {
        failures++;
        const message = err instanceof Error ? err.message : String(err);
        console.error(pc4.red(`  [FAIL] ${message}`));
      }
      continue;
    }
    let pdfPath = target;
    if (ext === ".tex") {
      const candidatePdf = path11.join(
        path11.dirname(target),
        `${path11.basename(target, ext)}.pdf`
      );
      const shouldBuild = options.build !== false || !fs9.existsSync(candidatePdf);
      if (shouldBuild) {
        console.log(pc4.bold(`Compiling ${relTarget} (2-pass pdfLaTeX)...`));
        const buildResult = await compileTexFile({
          texFile: target,
          stylesDir,
          passes: 2,
          clean: Boolean(options.clean)
        });
        if (!buildResult.success) {
          failures++;
          console.error(pc4.red(`  [FAIL] LaTeX compilation failed for ${relTarget}:`));
          if (buildResult.errorExcerpt) {
            console.error(pc4.dim(buildResult.errorExcerpt));
          }
          continue;
        }
        pdfPath = buildResult.pdfPath;
      } else {
        pdfPath = candidatePdf;
      }
    } else if (ext !== ".pdf") {
      failures++;
      console.error(
        pc4.red(`  [FAIL] Unsupported file type "${ext}" for ${relTarget} (expected .tex or .pdf).`)
      );
      continue;
    }
    const outPath = options.output ? path11.resolve(options.output) : defaultDocxPath(pdfPath, exact);
    const relOut = path11.relative(process.cwd(), outPath) || outPath;
    const effectiveEngine = rawEngine === "native" ? "auto" : rawEngine;
    const modeLabel = exact ? `exact 1:1 (${dpi} DPI)` : `editable (${effectiveEngine})`;
    console.log(pc4.bold(`Exporting ${relOut} [${modeLabel}]...`));
    if (!exact && process.platform === "win32" && (effectiveEngine === "auto" || effectiveEngine === "word")) {
      console.log(
        pc4.dim(
          `  (First time only: if Microsoft Word shows a PDF conversion dialog, click OK and check "Don't show this message again".)`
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
      const pagesInfo = result.pageCount ? `, ${result.pageCount} page(s)` : "";
      console.log(
        pc4.green(`  [OK] ${relOut}`) + pc4.dim(` (${result.mode} via ${result.engineUsed}${pagesInfo})`)
      );
    } catch (err) {
      failures++;
      const message = err instanceof Error ? err.message : String(err);
      console.error(pc4.red(`  [FAIL] ${message}`));
    }
  }
  if (failures > 0) {
    process.exit(1);
  }
}

// src/commands/init.ts
import path12 from "path";
import * as p2 from "@clack/prompts";
import pc5 from "picocolors";
function exitIfCancelled(value) {
  if (p2.isCancel(value)) {
    p2.cancel("Operation cancelled.");
    process.exit(0);
  }
  return value;
}
async function runInitCommand(directoryArg, options) {
  const manifest = loadKitManifest();
  const isNonInteractive = Boolean(options.yes || options.docs || options.preset);
  if (!isNonInteractive) {
    p2.intro(pc5.bgBlue(pc5.white(" MICTO Angono LGU \u2014 Document Workspace Generator ")));
  }
  let targetDirInput = directoryArg;
  if (!targetDirInput) {
    if (isNonInteractive) {
      targetDirInput = "micto-project";
    } else {
      targetDirInput = exitIfCancelled(
        await p2.text({
          message: "Project folder name or path:",
          placeholder: "micto-2026-project",
          defaultValue: "micto-2026-project",
          validate(value) {
            if (!value.trim()) return "Please provide a folder name.";
            return void 0;
          }
        })
      );
    }
  }
  const targetDir = path12.resolve(process.cwd(), targetDirInput);
  const defaultProjectName = options.name ?? path12.basename(targetDir);
  let projectName = defaultProjectName;
  if (!isNonInteractive && !options.name) {
    projectName = exitIfCancelled(
      await p2.text({
        message: "Project display title (used in README & config):",
        defaultValue: defaultProjectName,
        placeholder: defaultProjectName
      })
    );
  }
  let selectedTemplates = [];
  if (options.docs) {
    const ids = options.docs.split(",").map((s2) => s2.trim()).filter(Boolean);
    selectedTemplates = resolveTemplates(manifest, ids);
  } else if (options.preset) {
    const preset = manifest.presets.find(
      (pr) => pr.id.toLowerCase() === options.preset?.trim().toLowerCase()
    );
    if (!preset) {
      const validPresets = manifest.presets.map((pr) => pr.id).join(", ");
      throw new Error(
        `Unknown preset "${options.preset}". Valid presets: ${validPresets}`
      );
    }
    selectedTemplates = resolveTemplates(manifest, preset.templates);
  } else if (isNonInteractive) {
    selectedTemplates = manifest.templates;
  } else {
    const selectionMode = exitIfCancelled(
      await p2.select({
        message: "How would you like to choose documents?",
        options: [
          {
            value: "custom",
            label: "Select specific documents",
            hint: "Pick any combination from the 10 MICTO templates"
          },
          {
            value: "preset",
            label: "Use a workflow preset bundle",
            hint: "Procurement, IT Ops, Executive, Planning, or Full Kit"
          }
        ]
      })
    );
    if (selectionMode === "preset") {
      const presetId = exitIfCancelled(
        await p2.select({
          message: "Choose a preset bundle:",
          options: manifest.presets.map((pr) => ({
            value: pr.id,
            label: pr.label,
            hint: pr.description
          }))
        })
      );
      const chosen = manifest.presets.find((pr) => pr.id === presetId);
      selectedTemplates = resolveTemplates(manifest, chosen.templates);
    } else {
      const chosenIds = exitIfCancelled(
        await p2.multiselect({
          message: "Select the document templates to include (space to toggle, enter to confirm):",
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
  let letterhead = options.letterhead ?? true;
  let includeAgents = options.agents ?? true;
  let signatoryName = options.signatoryName ?? "";
  let signatoryTitle = options.signatoryTitle ?? "";
  if (!isNonInteractive) {
    if (options.letterhead === void 0) {
      letterhead = exitIfCancelled(
        await p2.confirm({
          message: "Include digital MICTO Angono LGU letterhead & footer banners? (No = pre-printed paper mode)",
          initialValue: true
        })
      );
    }
    if (options.agents === void 0) {
      includeAgents = exitIfCancelled(
        await p2.confirm({
          message: "Include Antigravity AI rules (AGENTS.md) and 5 MICTO skills (.agents/skills/)?",
          initialValue: true
        })
      );
    }
    if (!options.signatoryName) {
      const configureSignatory = exitIfCancelled(
        await p2.confirm({
          message: "Pre-fill a default signatory name & title for generated documents?",
          initialValue: false
        })
      );
      if (configureSignatory) {
        signatoryName = exitIfCancelled(
          await p2.text({
            message: "Default signatory full name:",
            placeholder: "e.g., ENGR. JUAN DELA CRUZ"
          })
        );
        signatoryTitle = exitIfCancelled(
          await p2.text({
            message: "Default signatory designation / title:",
            placeholder: "e.g., Information Technology Officer / MICTO Head"
          })
        );
      }
    }
  }
  const parsedYear = options.year ? Number(options.year) : (/* @__PURE__ */ new Date()).getFullYear();
  if (Number.isNaN(parsedYear) || parsedYear < 2e3 || parsedYear > 2100) {
    throw new Error(`Invalid year: ${options.year}`);
  }
  const s = isNonInteractive ? null : p2.spinner();
  s?.start("Scaffolding MICTO workspace...");
  const result = await scaffoldWorkspace({
    targetDir,
    projectName,
    templates: selectedTemplates,
    letterhead,
    includeAgents,
    signatory: { name: signatoryName, title: signatoryTitle },
    office: options.office ? slugify(options.office).toUpperCase() : void 0,
    year: parsedYear,
    force: options.force
  });
  s?.stop("MICTO workspace created.");
  const relDir = path12.relative(process.cwd(), result.targetDir) || ".";
  const docLines = result.createdDocs.map(
    (d) => `  ${pc5.cyan(d.docCode)}  docs/${d.slug}/main.tex  ${pc5.dim(`(${d.template.label})`)}`
  ).join("\n");
  const summary = [
    `${pc5.bold("Location:")} ${result.targetDir}`,
    `${pc5.bold("Bundled assets:")} styles/micto-doc.sty, assets/header.png, assets/footer.png${includeAgents ? ", AGENTS.md, .agents/skills/" : ""}`,
    "",
    pc5.bold("Created documents:"),
    docLines,
    "",
    pc5.bold("Next steps:"),
    `  cd ${relDir}`,
    `  micto doctor`,
    `  micto build --all --clean`
  ].join("\n");
  if (!isNonInteractive) {
    p2.note(summary, "Workspace Ready");
    p2.outro(pc5.green("Done! Open this folder in Antigravity or edit docs/<slug>/main.tex."));
  } else {
    console.log(summary);
  }
}

// src/commands/lint.ts
import path13 from "path";
import pc6 from "picocolors";
async function runLintCommand(fileArg, options) {
  const targets = [];
  if (fileArg && !options.all) {
    targets.push(path13.resolve(process.cwd(), fileArg));
  } else {
    const workspaceRoot = findWorkspaceRoot();
    if (!workspaceRoot) {
      throw new Error(
        'Provide a .tex file path or run "micto lint --all" inside a MICTO workspace.'
      );
    }
    targets.push(...await findWorkspaceTexFiles(workspaceRoot));
  }
  if (targets.length === 0) {
    console.log(pc6.yellow("No .tex files found to lint."));
    return;
  }
  let totalErrors = 0;
  let totalWarnings = 0;
  for (const file of targets) {
    const result = await lintTexFile(file);
    const rel = path13.relative(process.cwd(), result.file) || result.file;
    if (result.issues.length === 0) {
      console.log(`${pc6.green("PASS")} ${rel}`);
      continue;
    }
    const errors = result.issues.filter((i) => i.severity === "error");
    const warnings = result.issues.filter((i) => i.severity === "warning");
    totalErrors += errors.length;
    totalWarnings += warnings.length;
    const badge = errors.length > 0 ? pc6.red("FAIL") : pc6.yellow("WARN");
    console.log(`${badge} ${rel} (${errors.length} error(s), ${warnings.length} warning(s))`);
    for (const issue of result.issues) {
      const label = issue.severity === "error" ? pc6.red("error") : pc6.yellow("warn ");
      console.log(
        `  ${pc6.dim(`L${String(issue.line).padStart(3, " ")}`)} ${label} [${issue.rule}] ${issue.message}`
      );
    }
  }
  console.log("");
  if (totalErrors === 0 && totalWarnings === 0) {
    console.log(pc6.green(`Checked ${targets.length} file(s): ready for final build.`));
  } else {
    console.log(
      `Summary: ${pc6.red(`${totalErrors} error(s)`)}, ${pc6.yellow(`${totalWarnings} warning(s)`)} across ${targets.length} file(s).`
    );
    if (totalErrors > 0 || options.strict && totalWarnings > 0) {
      process.exitCode = 1;
    }
  }
}

// src/commands/list.ts
import pc7 from "picocolors";
function runListCommand() {
  const manifest = loadKitManifest();
  console.log(pc7.bold("Official MICTO Angono LGU Templates:\n"));
  for (const t of manifest.templates) {
    console.log(
      `  ${pc7.cyan(t.id.padEnd(10))} ${pc7.dim(`[${t.number}]`)} ${pc7.bold(t.label)} ${pc7.dim(`(${t.codePrefix}, ${t.mode})`)}`
    );
    console.log(`             ${pc7.dim(t.description)}`);
  }
  console.log(pc7.bold("\nWorkflow Presets (use with --preset <id>):\n"));
  for (const pr of manifest.presets) {
    console.log(
      `  ${pc7.green(pr.id.padEnd(13))} ${pc7.bold(pr.label)} ${pc7.dim(`-> ${pr.templates.join(", ")}`)}`
    );
  }
}

// src/commands/sync.ts
import pc8 from "picocolors";
async function runSyncCommand(options) {
  const workspaceRoot = findWorkspaceRoot();
  if (!workspaceRoot) {
    throw new Error(
      'No MICTO workspace found in current or parent directories. Run "micto sync" inside a generated workspace.'
    );
  }
  const result = await syncWorkspace({
    workspaceRoot,
    includeAgents: options.agents,
    dryRun: Boolean(options.dryRun)
  });
  const prefix = options.dryRun ? pc8.yellow("[DRY RUN] Would update") : pc8.green("Synced");
  console.log(
    `${prefix} workspace (${pc8.dim(`v${result.fromVersion} -> v${result.toVersion}`)}):`
  );
  for (const item of result.updatedItems) {
    console.log(`  - ${item}`);
  }
  console.log(pc8.dim("\nYour docs/ folder was left untouched."));
}

// src/cli.ts
var program = new Command();
program.name("micto").description(
  "CLI tool to scaffold, lint, build, and maintain official MICTO Angono LGU LaTeX documents and Antigravity AI agent skills."
).version(loadPackageVersion());
program.command("init [directory]").description("Create a self-contained MICTO document workspace with working documents, assets, styles, and AI skills").option("-d, --docs <ids>", "Comma-separated template IDs (e.g. proposal,tor,letter)").option("-p, --preset <id>", "Use a preset bundle (procurement, it-ops, executive, planning, full)").option("-n, --name <title>", "Project display title").option("--office <code>", "Office prefix for control codes (default: MICTO)").option("--year <year>", "Control code year (default: current year)").option("--no-letterhead", "Configure templates with noletterhead (for pre-printed paper)").option("--no-agents", "Omit AGENTS.md and .agents/skills/ from the generated workspace").option("--signatory-name <name>", "Default signatory full name").option("--signatory-title <title>", "Default signatory title/designation").option("-y, --yes", "Non-interactive mode using defaults").option("-f, --force", "Allow scaffolding into a non-empty directory").action(async (directory, opts, cmd) => {
  const letterhead = cmd.getOptionValueSource("letterhead") === "cli" ? opts.letterhead : void 0;
  const agents = cmd.getOptionValueSource("agents") === "cli" ? opts.agents : void 0;
  await runInitCommand(directory, { ...opts, letterhead, agents });
});
program.command("add [template] [name]").description("Scaffold a new document in docs/<name>/ inside an existing MICTO workspace").option("-t, --title <title>", "Custom PDF metadata title").option("--no-letterhead", "Use pre-printed paper mode (noletterhead) for this document").option("-f, --force", "Overwrite existing docs/<name>/main.tex").action(async (template, name, opts, cmd) => {
  const letterhead = cmd.getOptionValueSource("letterhead") === "cli" ? opts.letterhead : void 0;
  await runAddCommand(template, name, { ...opts, letterhead });
});
program.command("build [file]").description("Compile a MICTO LaTeX document (or all docs/) to PDF (2-pass pdfLaTeX) + editable Word (.docx)").option("-a, --all", "Compile all .tex files under docs/").option("-c, --clean", "Remove auxiliary LaTeX build files after compilation").option("--passes <count>", "Number of pdfLaTeX passes (default: 2)", "2").option("--no-docx", "Build PDF only (skip editable .docx generation)").option("-w, --watch", "Watch the target .tex file and recompile on save").action(async (file, opts) => {
  await runBuildCommand(file, opts);
});
program.command("export [file]").description("Export a MICTO document (.tex or .pdf) to Word (.docx): native editable Word by default, or --exact 1:1 visual pages").option("-a, --all", "Export all .tex files under docs/").option("-o, --output <path>", "Custom output .docx path (single-file mode)").option("--exact", "Produce exact 1:1 pixel-identical A4 .docx pages (non-editable 300 DPI images)").option("--dpi <number>", "Raster DPI for --exact mode (default: 300)", "300").option("--engine <engine>", "Editable converter engine: native (default), word, pdf2docx, libreoffice", "native").option("--no-build", "Skip pdfLaTeX build and reuse existing .pdf (PDF-backed modes only)").option("-c, --clean", "Remove auxiliary LaTeX files after compiling").action(async (file, opts) => {
  await runExportCommand(file, opts);
});
program.command("lint [file]").description("Check .tex files for leftover \\note{}, [TBD], or unfilled template placeholders").option("-a, --all", "Lint all .tex files under docs/").option("--strict", "Exit with non-zero code on warnings as well as errors").action(async (file, opts) => {
  await runLintCommand(file, opts);
});
program.command("doctor").description("Verify Node.js, pdfLaTeX, and required TeX packages for micto-doc.sty").action(async () => {
  await runDoctorCommand();
});
program.command("sync").description("Refresh styles/, assets/, AGENTS.md, and .agents/skills/ from the installed CLI without touching docs/").option("--no-agents", "Skip syncing AGENTS.md and .agents/skills/").option("--dry-run", "Show what would be updated without modifying files").action(async (opts, cmd) => {
  const agents = cmd.getOptionValueSource("agents") === "cli" ? opts.agents : void 0;
  await runSyncCommand({ ...opts, agents });
});
program.command("list").alias("ls").description("List all available MICTO document templates and workflow presets").action(() => {
  runListCommand();
});
program.parseAsync(process.argv).catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(pc9.red(`Error: ${message}`));
  process.exit(1);
});
