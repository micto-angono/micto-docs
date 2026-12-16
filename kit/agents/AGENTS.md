---
description: Workspace rules for MICTO Angono LGU official LaTeX documentation, correspondence, proposals, and technical reports.
---

# MICTO Angono LGU Documentation Workspace Rules

You are operating inside the **Municipal Information and Communication Technology Office (MICTO)** documentation kit for the **Municipality of Angono, Province of Rizal**.

## Institutional Identity
- **Agency:** Municipal Information and Communication Technology Office (MICTO)
- **LGU:** Municipality of Angono, Province of Rizal, Republic of the Philippines
- **Address:** M.L. Quezon Avenue, Brgy. San Isidro, Angono, Rizal
- **Contact:** Tel. No. 8539-2350, Local 1000 | E-mail: `mis@angono.gov.ph` | Website: `www.angono.gov.ph`
- **Official Assets:** `assets/header.png` and `assets/footer.png` (loaded automatically by `styles/micto-doc.sty`)

## Mandatory Workflow for Every Document
1. **Edit working documents inside `docs/<document-slug>/main.tex`.** To start a new document in this workspace, run `micto add <template-id> <slug>` (run `micto list` to see available template IDs).
2. **Always use `styles/micto-doc.sty`** so official MICTO letterhead, footer, typography, and spacing stay consistent across every deliverable.
3. **Remove all guide notes and bracketed placeholders** (`\note{...}`, `[placeholder]`) before finalizing a deliverable. If real facts, names, dates, or figures are missing, ask the user or mark them clearly with `[TBD: ...]` in drafts—never fabricate LGU officials, ordinance numbers, budget amounts, IP addresses, or citations.
4. **Apply the specialized workspace skills** in `.agents/skills/`:
   - `micto-doc-authoring` — selecting the right template, scaffolding, and LGU conventions
   - `micto-latex-formatting` — `micto-doc.sty` macros, tables, TikZ diagrams, and PDF verification
   - `micto-writing-style` — institutional LGU tone, clarity, and structure
   - `anti-ai-writing` — removing LLM clichés, synthetic rhythm, and fluff before final build
   - `micto-citations-references` — APA 7th references, Philippine legal citations, and zero-fabrication checks
5. **Lint, compile, and verify:** Run `micto lint docs/<slug>/main.tex` to catch leftover `\note{...}`, `[TBD: ...]`, or unfilled `[placeholder]` brackets, then build with `micto build docs/<slug>/main.tex --clean` — this compiles the 2-pass PDF **and** automatically generates the editable Word `main.docx` alongside it (use `--no-docx` for PDF only, or `micto export docs/<slug>/main.tex --exact` if a locked 1:1 visual `.docx` is requested). Live preview in VS Code / Antigravity **LaTeX Workshop** is preconfigured via `.vscode/settings.json` and `.latexmkrc`. Confirm zero LaTeX errors and inspect rendered pages when layout changes are non-trivial.
