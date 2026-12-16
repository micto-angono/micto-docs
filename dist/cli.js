#!/usr/bin/env node

// src/cli.ts
import { Command } from "commander";
import pc8 from "picocolors";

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

# Compile a single document (2-pass pdfLaTeX)
micto build docs/<slug>/main.tex --clean

# Compile all documents in docs/
micto build --all --clean

# Sync latest styles, letterhead assets, and AI skills from micto-docs
micto sync
\`\`\`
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
  const destTemplatesDir = path4.join(targetDir, "templates");
  await fsp.mkdir(destTemplatesDir, { recursive: true });
  const copiedTemplates = [];
  for (const tmpl of options.templates) {
    const srcFile = path4.join(kitRoot, "templates", tmpl.file);
    const destFile = path4.join(destTemplatesDir, tmpl.file);
    await fsp.copyFile(srcFile, destFile);
    copiedTemplates.push(tmpl.file);
  }
  const filteredManifest = {
    ...manifest,
    version: kitVersion,
    templates: options.templates
  };
  await fsp.writeFile(
    path4.join(destTemplatesDir, "manifest.json"),
    `${JSON.stringify(filteredManifest, null, 2)}
`,
    "utf8"
  );
  const docsDir = path4.join(targetDir, "docs");
  await fsp.mkdir(docsDir, { recursive: true });
  const createdDocs = [];
  for (const tmpl of options.templates) {
    const slug = tmpl.defaultSlug;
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
  await writeWorkspaceConfig(targetDir, config);
  await fsp.writeFile(
    path4.join(targetDir, "README.md"),
    generateWorkspaceReadme(config, createdDocs, manifest),
    "utf8"
  );
  return {
    targetDir,
    createdDocs,
    copiedTemplates,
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
  const localTemplatePath = path4.join(
    options.workspaceRoot,
    "templates",
    options.template.file
  );
  const kitTemplatePath = path4.join(kitRoot, "templates", options.template.file);
  const sourcePath = fs4.existsSync(localTemplatePath) ? localTemplatePath : kitTemplatePath;
  const rawTex = await fsp.readFile(sourcePath, "utf8");
  const patchedTex = patchTemplateTex(rawTex, {
    template: options.template,
    docCode,
    letterhead: effectiveLetterhead,
    title: options.title,
    signatory: config.defaultSignatory
  });
  await fsp.mkdir(destDir, { recursive: true });
  await fsp.writeFile(destFile, patchedTex, "utf8");
  let copiedMasterTemplate = false;
  if (!fs4.existsSync(localTemplatePath) && fs4.existsSync(kitTemplatePath)) {
    await fsp.mkdir(path4.dirname(localTemplatePath), { recursive: true });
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
async function syncWorkspace(options) {
  const kitRoot = getKitRoot();
  const kitVersion = loadPackageVersion();
  const manifest = loadKitManifest();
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
  if (options.syncTemplates) {
    const selectedIds = config?.selectedTemplates ?? [];
    const templatesToSync = selectedIds.length > 0 ? manifest.templates.filter((t) => selectedIds.includes(t.id)) : [];
    for (const tmpl of templatesToSync) {
      actions.push({
        label: `templates/${tmpl.file}`,
        run: async () => {
          const destTemplates = path4.join(options.workspaceRoot, "templates");
          await fsp.mkdir(destTemplates, { recursive: true });
          await fsp.copyFile(
            path4.join(kitRoot, "templates", tmpl.file),
            path4.join(destTemplates, tmpl.file)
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
  console.log(`  Template     : ${template.label} (${template.file})`);
  if (result.copiedMasterTemplate) {
    console.log(`  Added master : templates/${template.file}`);
  }
  console.log(`  Build with   : ${pc.dim(`micto build ${relFile} --clean`)}`);
}

// src/commands/build.ts
import fs6 from "fs";
import path8 from "path";
import pc2 from "picocolors";

// src/core/latex-runner.ts
import { spawn } from "child_process";
import fs5 from "fs";
import fsp2 from "fs/promises";
import path6 from "path";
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
    const child = spawn(command, args, {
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
  const resolvedTex = path6.resolve(options.texFile);
  if (!fs5.existsSync(resolvedTex)) {
    throw new Error(`TeX file not found: ${resolvedTex}`);
  }
  const texDir = path6.dirname(resolvedTex);
  const texName = path6.basename(resolvedTex);
  const baseName = path6.basename(resolvedTex, path6.extname(resolvedTex));
  const pdfPath = path6.join(texDir, `${baseName}.pdf`);
  const passes = options.passes ?? 2;
  const normalizedStyles = path6.resolve(options.stylesDir).replace(/\\/g, "/");
  const prevTexInputs = process.env.TEXINPUTS ?? "";
  const texInputs = `${normalizedStyles}//${path6.delimiter}${prevTexInputs}${path6.delimiter}`;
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
      const logPath = path6.join(texDir, `${baseName}.log`);
      let excerpt = result.stderr || result.stdout;
      if (fs5.existsSync(logPath)) {
        const logContent = await fsp2.readFile(logPath, "utf8");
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
      const target = path6.join(texDir, `${baseName}${ext}`);
      if (fs5.existsSync(target)) {
        await fsp2.unlink(target);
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
  return results;
}

// src/core/linter.ts
import fsp3 from "fs/promises";
import path7 from "path";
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
  const resolved = path7.resolve(filePath);
  const raw = await fsp3.readFile(resolved, "utf8");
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
  const docsDir = path7.join(workspaceRoot, "docs");
  const found = [];
  async function walk(dir) {
    let entries;
    try {
      entries = await fsp3.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const fullPath = path7.join(dir, entry.name);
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

// src/commands/build.ts
async function compileOne(texFile, stylesDir, passes, clean) {
  const relFile = path8.relative(process.cwd(), texFile) || texFile;
  console.log(pc2.bold(`Building ${relFile}...`));
  const result = await compileTexFile({
    texFile,
    stylesDir,
    passes,
    clean,
    onPass(pass, total) {
      console.log(pc2.dim(`  [Pass ${pass}/${total}] pdflatex ${path8.basename(texFile)}`));
    }
  });
  if (result.success) {
    const relPdf = path8.relative(process.cwd(), result.pdfPath) || result.pdfPath;
    console.log(pc2.green(`  Built successfully: ${relPdf}`));
    return true;
  }
  console.error(
    pc2.red(`  pdfLaTeX failed on pass ${result.passesRun} for ${relFile}:`)
  );
  if (result.errorExcerpt) {
    console.error(pc2.dim(result.errorExcerpt));
  }
  return false;
}
async function runBuildCommand(fileArg, options) {
  const workspaceRoot = findWorkspaceRoot();
  const stylesDir = workspaceRoot && fs6.existsSync(path8.join(workspaceRoot, "styles")) ? path8.join(workspaceRoot, "styles") : path8.join(getKitRoot(), "styles");
  const passes = options.passes ? Number(options.passes) : 2;
  if (Number.isNaN(passes) || passes < 1 || passes > 5) {
    throw new Error(`Invalid --passes value: ${options.passes} (expected 1-5)`);
  }
  const clean = Boolean(options.clean);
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
      const ok2 = await compileOne(f, stylesDir, passes, clean);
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
  const targetFile = path8.resolve(process.cwd(), fileArg);
  const ok = await compileOne(targetFile, stylesDir, passes, clean);
  if (!ok) {
    process.exitCode = 1;
  }
  if (options.watch) {
    console.log(pc2.cyan(`
Watching ${path8.relative(process.cwd(), targetFile)} for changes (Ctrl+C to stop)...`));
    let timer = null;
    let compiling = false;
    fs6.watch(targetFile, () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(async () => {
        if (compiling) return;
        compiling = true;
        try {
          await compileOne(targetFile, stylesDir, passes, clean);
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
    const icon = check.ok ? pc3.green("OK  ") : pc3.red("FAIL");
    console.log(`  ${icon} ${pc3.bold(check.name)}: ${check.detail}`);
    if (!check.ok) failed++;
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

// src/commands/init.ts
import path9 from "path";
import * as p2 from "@clack/prompts";
import pc4 from "picocolors";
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
    p2.intro(pc4.bgBlue(pc4.white(" MICTO Angono LGU \u2014 Document Workspace Generator ")));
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
  const targetDir = path9.resolve(process.cwd(), targetDirInput);
  const defaultProjectName = options.name ?? path9.basename(targetDir);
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
  const relDir = path9.relative(process.cwd(), result.targetDir) || ".";
  const docLines = result.createdDocs.map(
    (d) => `  ${pc4.cyan(d.docCode)}  docs/${d.slug}/main.tex  ${pc4.dim(`(${d.template.label})`)}`
  ).join("\n");
  const summary = [
    `${pc4.bold("Location:")} ${result.targetDir}`,
    `${pc4.bold("Templates copied:")} ${result.copiedTemplates.length} selected master template(s) in templates/`,
    `${pc4.bold("Bundled assets:")} styles/micto-doc.sty, assets/header.png, assets/footer.png${includeAgents ? ", AGENTS.md, .agents/skills/" : ""}`,
    "",
    pc4.bold("Scaffolded documents:"),
    docLines,
    "",
    pc4.bold("Next steps:"),
    `  cd ${relDir}`,
    `  micto doctor`,
    `  micto build --all --clean`
  ].join("\n");
  if (!isNonInteractive) {
    p2.note(summary, "Workspace Ready");
    p2.outro(pc4.green("Done! Open this folder in Antigravity or edit docs/<slug>/main.tex."));
  } else {
    console.log(summary);
  }
}

// src/commands/lint.ts
import path10 from "path";
import pc5 from "picocolors";
async function runLintCommand(fileArg, options) {
  const targets = [];
  if (fileArg && !options.all) {
    targets.push(path10.resolve(process.cwd(), fileArg));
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
    console.log(pc5.yellow("No .tex files found to lint."));
    return;
  }
  let totalErrors = 0;
  let totalWarnings = 0;
  for (const file of targets) {
    const result = await lintTexFile(file);
    const rel = path10.relative(process.cwd(), result.file) || result.file;
    if (result.issues.length === 0) {
      console.log(`${pc5.green("PASS")} ${rel}`);
      continue;
    }
    const errors = result.issues.filter((i) => i.severity === "error");
    const warnings = result.issues.filter((i) => i.severity === "warning");
    totalErrors += errors.length;
    totalWarnings += warnings.length;
    const badge = errors.length > 0 ? pc5.red("FAIL") : pc5.yellow("WARN");
    console.log(`${badge} ${rel} (${errors.length} error(s), ${warnings.length} warning(s))`);
    for (const issue of result.issues) {
      const label = issue.severity === "error" ? pc5.red("error") : pc5.yellow("warn ");
      console.log(
        `  ${pc5.dim(`L${String(issue.line).padStart(3, " ")}`)} ${label} [${issue.rule}] ${issue.message}`
      );
    }
  }
  console.log("");
  if (totalErrors === 0 && totalWarnings === 0) {
    console.log(pc5.green(`Checked ${targets.length} file(s): ready for final build.`));
  } else {
    console.log(
      `Summary: ${pc5.red(`${totalErrors} error(s)`)}, ${pc5.yellow(`${totalWarnings} warning(s)`)} across ${targets.length} file(s).`
    );
    if (totalErrors > 0 || options.strict && totalWarnings > 0) {
      process.exitCode = 1;
    }
  }
}

// src/commands/list.ts
import pc6 from "picocolors";
function runListCommand() {
  const manifest = loadKitManifest();
  console.log(pc6.bold("Official MICTO Angono LGU Templates:\n"));
  for (const t of manifest.templates) {
    console.log(
      `  ${pc6.cyan(t.id.padEnd(10))} ${pc6.dim(`[${t.number}]`)} ${pc6.bold(t.label)} ${pc6.dim(`(${t.codePrefix}, ${t.mode})`)}`
    );
    console.log(`             ${pc6.dim(t.description)}`);
  }
  console.log(pc6.bold("\nWorkflow Presets (use with --preset <id>):\n"));
  for (const pr of manifest.presets) {
    console.log(
      `  ${pc6.green(pr.id.padEnd(13))} ${pc6.bold(pr.label)} ${pc6.dim(`-> ${pr.templates.join(", ")}`)}`
    );
  }
}

// src/commands/sync.ts
import pc7 from "picocolors";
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
    syncTemplates: Boolean(options.templates),
    dryRun: Boolean(options.dryRun)
  });
  const prefix = options.dryRun ? pc7.yellow("[DRY RUN] Would update") : pc7.green("Synced");
  console.log(
    `${prefix} workspace (${pc7.dim(`v${result.fromVersion} -> v${result.toVersion}`)}):`
  );
  for (const item of result.updatedItems) {
    console.log(`  - ${item}`);
  }
  console.log(pc7.dim("\nYour docs/ folder was left untouched."));
}

// src/cli.ts
var program = new Command();
program.name("micto").description(
  "CLI tool to scaffold, lint, build, and maintain official MICTO Angono LGU LaTeX documents and Antigravity AI agent skills."
).version(loadPackageVersion());
program.command("init [directory]").description("Create a self-contained MICTO document workspace with selected templates, assets, styles, and AI skills").option("-d, --docs <ids>", "Comma-separated template IDs (e.g. proposal,tor,letter)").option("-p, --preset <id>", "Use a preset bundle (procurement, it-ops, executive, planning, full)").option("-n, --name <title>", "Project display title").option("--office <code>", "Office prefix for control codes (default: MICTO)").option("--year <year>", "Control code year (default: current year)").option("--no-letterhead", "Configure templates with noletterhead (for pre-printed paper)").option("--no-agents", "Omit AGENTS.md and .agents/skills/ from the generated workspace").option("--signatory-name <name>", "Default signatory full name").option("--signatory-title <title>", "Default signatory title/designation").option("-y, --yes", "Non-interactive mode using defaults").option("-f, --force", "Allow scaffolding into a non-empty directory").action(async (directory, opts, cmd) => {
  const letterhead = cmd.getOptionValueSource("letterhead") === "cli" ? opts.letterhead : void 0;
  const agents = cmd.getOptionValueSource("agents") === "cli" ? opts.agents : void 0;
  await runInitCommand(directory, { ...opts, letterhead, agents });
});
program.command("add [template] [name]").description("Scaffold a new document in docs/<name>/ inside an existing MICTO workspace").option("-t, --title <title>", "Custom PDF metadata title").option("--no-letterhead", "Use pre-printed paper mode (noletterhead) for this document").option("-f, --force", "Overwrite existing docs/<name>/main.tex").action(async (template, name, opts, cmd) => {
  const letterhead = cmd.getOptionValueSource("letterhead") === "cli" ? opts.letterhead : void 0;
  await runAddCommand(template, name, { ...opts, letterhead });
});
program.command("build [file]").description("Compile a MICTO LaTeX document (or all docs/) cleanly with 2-pass pdfLaTeX").option("-a, --all", "Compile all .tex files under docs/").option("-c, --clean", "Remove auxiliary LaTeX build files after compilation").option("--passes <count>", "Number of pdfLaTeX passes (default: 2)", "2").option("-w, --watch", "Watch the target .tex file and recompile on save").action(async (file, opts) => {
  await runBuildCommand(file, opts);
});
program.command("lint [file]").description("Check .tex files for leftover \\note{}, [TBD], or unfilled template placeholders").option("-a, --all", "Lint all .tex files under docs/").option("--strict", "Exit with non-zero code on warnings as well as errors").action(async (file, opts) => {
  await runLintCommand(file, opts);
});
program.command("doctor").description("Verify Node.js, pdfLaTeX, and required TeX packages for micto-doc.sty").action(async () => {
  await runDoctorCommand();
});
program.command("sync").description("Refresh styles/, assets/, AGENTS.md, and .agents/skills/ from the installed CLI without touching docs/").option("--no-agents", "Skip syncing AGENTS.md and .agents/skills/").option("--templates", "Also refresh selected master files in templates/").option("--dry-run", "Show what would be updated without modifying files").action(async (opts, cmd) => {
  const agents = cmd.getOptionValueSource("agents") === "cli" ? opts.agents : void 0;
  await runSyncCommand({ ...opts, agents });
});
program.command("list").alias("ls").description("List all available MICTO document templates and workflow presets").action(() => {
  runListCommand();
});
program.parseAsync(process.argv).catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(pc8.red(`Error: ${message}`));
  process.exit(1);
});
