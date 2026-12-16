---
name: micto-template-maintenance
description: >-
  Guides adding or updating master LaTeX templates (templates/*.tex),
  templates/manifest.json, styles/micto-doc.sty, and letterhead assets in the
  micto-docs source repository while keeping tex-patcher.ts, linter.ts, and
  2-pass pdfLaTeX builds in sync. Use whenever editing master templates, style
  macros, presets, or end-user document skills in kit/agents/.
---

# MICTO Template & Style Maintenance

Use this workflow whenever modifying `templates/`, `styles/micto-doc.sty`, `assets/`, or `kit/agents/`.

## 1. Template Contract With the CLI

Master templates in `templates/` must stay compatible with `src/core/tex-patcher.ts` and `src/core/linter.ts`:

- **Package loading:** Place `\makeatletter\def\input@path{{../../styles/}{../styles/}{styles/}}\makeatother` right before `\usepackage[<mode>]{micto-doc}` (where `<mode>` is `letter`, `report`, `formal`, or `compact`) so LaTeX Workshop preview and raw `pdflatex` find `styles/micto-doc.sty` without needing `TEXINPUTS`. `tex-patcher.ts` injects `,noletterhead` into this `\usepackage[...]{micto-doc}` line when `--no-letterhead` is chosen.
- **Control code token:** Include a default control number matching `MICTO-<codePrefix>-YYYY-001` (e.g., `MICTO-PRP-2026-001`) so `tex-patcher.ts` replaces it with the auto-incremented workspace code.
- **Date token:** Use `[DD Month YYYY]` where the current official date should be substituted on `micto init` / `micto add`.
- **PDF metadata:** Include `pdftitle={...}` inside `\hypersetup{...}` so `--title` overrides work cleanly.
- **Signatory tokens:** Use `[FULL NAME OF SIGNATORY]` (or `[FULL NAME OF MICTO HEAD / SIGNATORY]`) and `[Position Title, e.g., Information Technology Officer / MICTO Head]` where default signatory substitution should apply.
- **Guide notes & placeholders:** Use `\note{...}` for template instructions and `[Bracketed Placeholders]` for fields users must fill—`src/core/linter.ts` flags both before final build.

## 2. Keeping `templates/manifest.json` in Sync

When adding or renaming a master template:
1. Name the file `templates/<NN>-<slug>.tex` (continuing numbering from `templates/manifest.json`).
2. Add or update its entry in `templates/manifest.json` with:
   - `id` (short CLI alias, e.g., `proposal`)
   - `number`, `file`, `defaultSlug`, `label`, `description`
   - `codePrefix` (3-letter uppercase code matching `MICTO-<PREFIX>-YYYY-NNN` in the `.tex` file)
   - `mode` (`letter` | `report` | `formal` | `compact`) and `category`
3. Update relevant `presets` in `templates/manifest.json` (always include new templates in the `full` preset).
4. Update end-user docs if needed:
   - `kit/agents/skills/micto-doc-authoring/SKILL.md` (template selection table + alias list)
   - `README.md` (available template IDs)

## 3. Updating `styles/micto-doc.sty` or `kit/agents/`

- Keep backward compatibility for existing user workspaces that upgrade via `micto sync` (which overwrites `styles/`, `assets/`, `AGENTS.md`, and `.agents/skills/` without touching `docs/`).
- If adding or changing macros/options in `styles/micto-doc.sty`, update `kit/agents/skills/micto-latex-formatting/references/style-reference.md` and `kit/agents/skills/micto-latex-formatting/SKILL.md`.
- Never place end-user document skills in root `.agents/skills/`—all user-facing rules and skills belong under `kit/agents/`.

## 4. Verification Checklist

1. **Test template patching & linting:** Run `micto init` or `micto add` in a temporary directory using `node ./dist/cli.js` (after `npm run bundle` if `src/` changed) and inspect the generated `docs/<slug>/main.tex`.
2. **Test 2-pass LaTeX compilation:** Compile every modified template via `node ./dist/cli.js build <temp-workspace>/docs/<slug>/main.tex --clean` (or `pdflatex` twice with `TEXINPUTS` pointing to `styles/`).
3. **Check logs & layout:** Confirm exit code `0`, zero LaTeX errors, no `??` undefined references, and no clipping against `assets/header.png` / `assets/footer.png` (render PNGs with `pdftoppm -png -r 150` when changing margins, TikZ overlays, or cover/signatory layouts).
