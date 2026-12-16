---
name: micto-cli-release
description: >-
  Guides building, smoke-testing, packaging, and releasing the micto-docs CLI
  for direct GitHub installation (npm install -g github:micto-angono/micto-docs).
  Use whenever preparing a commit/push after CLI changes, bumping versions,
  verifying npm pack contents, or debugging installation issues.
---

# MICTO CLI Release & Packaging Workflow

Use this checklist before committing/pushing changes to `src/`, `package.json`, `kit/`, `templates/`, or `styles/`.

## 1. Version Alignment (When Releasing a New Version)

If bumping the release version, update **both** files to the same semver string:
- `package.json` → `"version"`
- `templates/manifest.json` → `"version"`

## 2. Check Packaging Invariants in `package.json`

Verify before building:
- `"scripts"` does **not** define `prepare`, `prepack`, `build`, `preinstall`, `install`, or `postinstall` (these trigger npm `pacote` git-dependency preparation, which breaks `npm install -g github:micto-angono/micto-docs` on npm 9–11 due to leaked `npm_config_global=true`). Use `"bundle": "tsup"`.
- `"files"` contains: `dist`, `templates`, `styles`, `assets`, `kit`, `README.md` (and does **not** ship maintainer-only root `AGENTS.md` or `.agents/`).
- `.gitignore` does **not** ignore `dist/` so `dist/cli.js` is committed.

## 3. Typecheck and Rebuild the Bundle

```powershell
npm run typecheck
npm run bundle
```

Confirm:
- Zero TypeScript errors
- `dist/cli.js` is freshly generated and starts with `#!/usr/bin/env node`

## 4. Verify Tarball Contents (`npm pack --dry-run`)

```powershell
npm pack --dry-run
```

Confirm:
- No lifecycle/prepare script executes during pack
- `dist/cli.js` is included
- `kit/agents/AGENTS.md` and all 5 skills under `kit/agents/skills/` are included
- All `templates/*.tex`, `templates/manifest.json`, `styles/micto-doc.sty`, and `assets/*.png` are included
- No `src/`, `node_modules/`, `docs/`, or maintainer root `.agents/` files leak into the tarball

## 5. End-to-End CLI Smoke Test

Test the built bundle directly against a temporary folder (do not pollute the repo working tree):

```powershell
$cli = Resolve-Path ./dist/cli.js
$tmp = Join-Path $env:TEMP "micto-smoke-test"
Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue

node $cli --version
node $cli list
node $cli init $tmp --preset procurement --name "Smoke Test" --signatory-name "Juan Dela Cruz" --signatory-title "MICTO Head"

Push-Location $tmp
node $cli add memo test-advisory
node $cli lint --all
node $cli sync --dry-run
Pop-Location

Remove-Item $tmp -Recurse -Force
```

Verify in the generated `$tmp` workspace before deleting it:
- `$tmp\AGENTS.md` exists and references `micto add` / `micto lint` / `micto build`
- `$tmp\.agents\skills\` contains all 5 MICTO document skills
- `$tmp\styles\micto-doc.sty`, `$tmp\assets\header.png`, `$tmp\assets\footer.png`, and `$tmp\micto.config.json` exist
- Generated `.tex` files in `$tmp\docs\` have patched control codes, today's date, and signatory info

## 6. Commit, Push, and Verify Global GitHub Install

```powershell
git status -sb
git add -A
git commit -m "<conventional commit message>"
git push origin main
```

After pushing (and optionally tagging `git tag vX.Y.Z; git push origin vX.Y.Z`), verify the real install command colleagues run:

```powershell
npm install -g github:micto-angono/micto-docs
micto --version
micto doctor
```
