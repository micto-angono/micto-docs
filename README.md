# MICTO Angono LGU — LaTeX Document Kit & CLI (`micto-docs`)

Official documentation kit, **Antigravity Agent Skills** bundle, and **Node.js CLI** for the **Municipal Information and Communication Technology Office (MICTO), Municipality of Angono, Province of Rizal**.

Built on A4 formal typography (Helvetica sans-serif, Roman-numeral sections, APA 7th tables and references) and branded with the official MICTO Angono LGU letterhead (`assets/header.png`) and footer (`assets/footer.png`).

---

## Install & Share via GitHub (Colleagues)

Requires **Node.js 20+** and a LaTeX distribution (**MiKTeX** on Windows or **TeX Live** on macOS/Linux) for PDF compilation.

### Option 1: Install Globally (Recommended)

```powershell
npm install -g github:micto-angono/micto-docs
```

Once installed globally, colleagues can run `micto` from any directory:

```powershell
micto init ict-training-proposal
```

> **Private Organization Repo?** Colleagues just need GitHub SSH or Git Credential Manager signed in on their machine, and `npm install -g github:micto-angono/micto-docs` works automatically (or use `git+https://github.com/micto-angono/micto-docs.git`).

### Option 2: Run Without Global Install (`npx`)

```powershell
npx github:micto-angono/micto-docs init ict-training-proposal
```

### Option 3: Local Development / Testing Before Pushing

```powershell
npm install
npm run bundle
npm link
micto --help
```

> **Note for maintainers:** `dist/cli.js` is committed to Git and `package.json` intentionally avoids `prepare`/`build` lifecycle scripts so `npm install -g github:micto-angono/micto-docs` installs directly without triggering npm's git-dependency preparation step. Re-run `npm run bundle` and commit `dist/cli.js` whenever `src/` changes.

---

## CLI Commands

### 1. `micto init [directory]` — Generate a Self-Contained Document Workspace

Launches an interactive wizard to choose one or more document types (or a workflow preset) and creates a clean workspace containing **only your actual working documents** in `docs/<slug>/main.tex` (named after your project folder when a single document is selected), plus `styles/micto-doc.sty`, `assets/`, `AGENTS.md`, `.agents/skills/`, `.gitignore`, and `micto.config.json`. Master templates stay bundled inside the `micto` CLI so `micto add` can generate additional documents anytime without cluttering your workspace.

```powershell
# Interactive wizard (choose any letter, memo, proposal, report, or preset)
micto init ict-training-proposal

# Single working document (creates docs/ict-training-proposal/main.tex)
micto init ict-training-proposal --docs proposal

# Multiple documents (e.g., proposal + TOR + transmittal letter)
micto init network-modernization-2026 --docs proposal,tor,letter

# Non-interactive with a workflow preset
micto init q3-procurement --preset procurement

# Pre-printed physical MICTO letterhead mode (omits digital header/footer images)
micto init official-letters --docs letter,memo --no-letterhead
```

Available presets: `procurement` | `it-ops` | `executive` | `planning` | `full`

### 2. `micto list` — View All Templates & Presets

```powershell
micto list
```

### 3. `micto add [template] [name]` — Add a New Document to a Workspace

Scaffolds a new document into `docs/<slug>/main.tex` with an auto-incremented control code (e.g., `MICTO-PRP-2026-002`) and today's formatted date:

```powershell
micto add proposal ict-equipment-proposal
micto add letter endorsement-letter --title "Endorsement of FY 2026 ICT Training Program"
micto add memo network-maintenance-advisory
```

Available template IDs:
`letter` | `plan` | `research` | `doc` | `proposal` | `memo` | `brief` | `incident` | `minutes` | `tor`

### 4. `micto lint [file | --all]` — Pre-Build Quality Gate

Scans `.tex` files for leftover `\note{...}` guide notes, `[TBD: ...]` markers, and unfilled `[placeholder]` brackets before generating final PDFs:

```powershell
micto lint --all
micto lint docs/ict-training-proposal/main.tex --strict
```

### 5. `micto build [file | --all]` — 2-Pass PDF + Editable Word (`.docx`) Build & Live Preview

Automatically sets `TEXINPUTS` for `styles/micto-doc.sty` (Windows, macOS, Linux), runs `pdflatex` twice so TikZ letterhead overlays, TOC, and `Page X of Y` render cleanly, **and generates the editable Word `.docx` right beside the `.pdf`** (pass `--no-docx` for PDF only). Every generated workspace also includes `.vscode/settings.json` and `.latexmkrc` so **LaTeX Workshop** live preview works out of the box on save.

```powershell
micto build docs/ict-training-proposal/main.tex --clean
micto build docs/endorsement-letter/main.tex --clean
micto build --all --clean
micto build docs/ict-training-proposal/main.tex --no-docx --clean
micto build docs/ict-training-proposal/main.tex --watch
```

### 6. `micto export [file | --all]` — Export to Editable Word (`.docx`)

Exports MICTO `.tex` documents to Microsoft Word `.docx` in either of two modes:

- **Native Editable Word (default):** Directly converts `.tex` into a real, fully editable Microsoft Word `.docx` — official MICTO `header.png` / `footer.png` in Word Headers & Footers, dynamic `Page X of Y` & document control code fields, editable headings (`I.`, `A.`), shaded tables, callout boxes, lists, cover pages, memo blocks, signatories, code listings, and inline figures/TikZ diagrams. Works offline and cross-platform with zero popup dialogs.
- **Exact 1:1 Visual (`--exact`, optional):** Renders every compiled PDF page at 300 DPI (`pdftoppm` / Ghostscript) as locked full-bleed A4 pages inside `.docx` when pixel-identical non-editable submission is needed.

```powershell
# Native editable Word (.docx — recommended)
micto export docs/ict-training-proposal/main.tex
micto export docs/endorsement-letter/main.tex

# Exact 1:1 pixel-identical Word (.docx, 300 DPI non-editable)
micto export docs/ict-training-proposal/main.tex --exact

# Export all documents in docs/
micto export --all
```

### 7. `micto doctor` — Check Local LaTeX & Word Export Environment

Verifies Node.js, `pdflatex`, required TeX packages for `styles/micto-doc.sty`, and optional Word export tools (`WINWORD.EXE`, `pdftoppm`, `pdf2docx`, LibreOffice):

```powershell
micto doctor
```

### 8. `micto sync` — Upgrade Styles, Assets, Preview Config & AI Skills Without Touching `docs/`

When you pull a newer version of `micto-docs` from GitHub (e.g., updated letterhead banners, `micto-doc.sty`, `.vscode/settings.json` / `.latexmkrc`, or `.agents/skills/`), run inside any existing workspace:

```powershell
micto sync --dry-run   # preview updates
micto sync             # refresh styles/, assets/, preview config, AGENTS.md, .agents/skills/
```

---

## Repository Structure

```text
micto-docs-template/
├── package.json                      # CLI package ("bin": micto / micto-docs)
├── dist/cli.js                       # Prebuilt ESM CLI bundle (committed for direct GitHub install)
├── tsconfig.json / tsup.config.ts    # TypeScript + bundler config
├── src/
│   ├── cli.ts                        # CLI entrypoint
│   ├── commands/                     # init, add, build, export, lint, doctor, sync, list
│   └── core/                         # manifest, config, tex-patcher, linter, latex-runner, native-docx, docx-exporter, scaffold
├── AGENTS.md                         # Maintainer rules for developing this CLI & kit repo
├── .agents/skills/                   # Maintainer skills (template maintenance & CLI release)
├── kit/agents/                       # End-user AGENTS.md + 5 MICTO skills copied by micto init/sync
├── assets/                           # Official header.png & footer.png
├── styles/micto-doc.sty              # Unified LaTeX style package
├── templates/
│   ├── manifest.json                 # Single source of truth for templates & presets
│   └── 01..10-*.tex                  # 10 ready-to-compile master templates
└── scripts/                          # Legacy PowerShell helpers (new-doc.ps1, build.ps1)
```

---

## Pushing to Your Organization's GitHub

```powershell
git init
git add .
git commit -m "feat: add MICTO Angono LGU document CLI and template kit"
git branch -M main
git remote add origin https://github.com/micto-angono/micto-docs.git
git push -u origin main
```

Once pushed, colleagues install with:

```powershell
npm install -g github:micto-angono/micto-docs
```

---

## Maintainer

- **[@nehry-micto](https://github.com/nehry-micto)** — Municipal Information and Communication Technology Office (MICTO), Municipality of Angono, Rizal

## License

- **Code, LaTeX Style, Templates & Agent Skills:** Licensed under the [MIT License](LICENSE).
- **Official LGU Letterhead & Seals (`assets/header.png`, `assets/footer.png`):** Excluded from the MIT grant; see [NOTICE](NOTICE). Replace these graphics with your own agency branding if adapting this kit outside MICTO Angono, Rizal.
