---
description: Maintainer rules for developing, testing, and releasing the micto-docs CLI and MICTO Angono LGU LaTeX template kit.
---

# micto-docs Repository Maintainer Rules

You are working on the **source repository** for the `micto-docs` CLI and LaTeX documentation kit (`github:micto-angono/micto-docs`), NOT inside a generated end-user document workspace.

## Repository Boundaries
- **CLI source (`src/`):** TypeScript (ESM, strict mode, Node >= 20). Always use `.js` extensions on relative imports (e.g., `import { getKitRoot } from './paths.js';`).
- **Prebuilt CLI bundle (`dist/cli.js`):** Committed to Git so `npm install -g github:micto-angono/micto-docs` and `npx github:micto-angono/micto-docs` work directly without compiling on the user's machine.
- **Shipped kit payload (`templates/`, `styles/`, `assets/`, `kit/agents/`):** Packaged via `"files"` in `package.json` and copied into user workspaces by `micto init` and `micto sync`.
- **End-user agent rules & skills live in `kit/agents/`:** Never place end-user document-drafting skills in root `.agents/`. Root `AGENTS.md` and `.agents/skills/` are strictly for maintainers of this repo.

## Packaging & Build Invariants
1. **Never add `prepare`, `prepack`, `build`, `preinstall`, `install`, or `postinstall` scripts to `package.json`.** npm's `pacote` runs a child `npm install` for git dependencies whenever any of those script names exist, which fails under `npm install -g` on modern npm because `npm_config_global=true` leaks into the child process. Always use `"bundle": "tsup"`.
2. **Always rebuild `dist/cli.js` after any edit under `src/`:**
   ```powershell
   npm run typecheck
   npm run bundle
   ```
3. **Keep `package.json` `"version"` and `templates/manifest.json` `"version"` in sync** when cutting a release.

## Maintainer Skills (`.agents/skills/`)
- `micto-template-maintenance` — adding or editing master `.tex` templates, `templates/manifest.json`, `styles/micto-doc.sty`, and verifying `tex-patcher.ts` / `linter.ts` + 2-pass `pdflatex` builds.
- `micto-cli-release` — version bumping, rebuilding `dist/cli.js`, verifying `npm pack --dry-run`, running CLI smoke tests (`init`, `add`, `lint`, `sync`, `doctor`), and releasing to GitHub.
