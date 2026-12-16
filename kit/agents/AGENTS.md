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
1. **Never edit files inside `templates/` directly** unless the user explicitly asks to update a master template. Always scaffold a new document into `docs/<document-slug>/` using `micto add <template> <slug>` (or by copying the selected template).
2. **Always use `styles/micto-doc.sty`** so official MICTO letterhead, footer, typography, and spacing stay consistent across every deliverable.
3. **Remove all guide notes and bracketed placeholders** (`\note{...}`, `[placeholder]`) before finalizing a deliverable. If real facts, names, dates, or figures are missing, ask the user or mark them clearly with `[TBD: ...]` in drafts—never fabricate LGU officials, ordinance numbers, budget amounts, IP addresses, or citations.
4. **Apply the specialized workspace skills** in `.agents/skills/`:
   - `micto-doc-authoring` — selecting the right template, scaffolding, and LGU conventions
   - `micto-latex-formatting` — `micto-doc.sty` macros, tables, TikZ diagrams, and PDF verification
   - `micto-writing-style` — institutional LGU tone, clarity, and structure
   - `anti-ai-writing` — removing LLM clichés, synthetic rhythm, and fluff before final build
   - `micto-citations-references` — APA 7th references, Philippine legal citations, and zero-fabrication checks
5. **Lint, compile, and verify:** Run `micto lint docs/<slug>/main.tex` to catch leftover `\note{...}`, `[TBD: ...]`, or unfilled `[placeholder]` brackets, then build with `micto build docs/<slug>/main.tex --clean` (runs `pdflatex` twice so TikZ letterhead overlays, Table of Contents, and `Page X of Y` resolve cleanly). Confirm zero LaTeX errors and inspect rendered pages when layout changes are non-trivial.
