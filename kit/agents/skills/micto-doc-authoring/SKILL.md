---
name: micto-doc-authoring
description: >-
  Guides end-to-end creation of official documents for MICTO (Municipal Information
  and Communication Technology Office), Municipality of Angono, Rizal. Use whenever
  the user asks to draft, scaffold, or produce an official letter, memorandum, ICT
  plan, research study, technical documentation, SOP, project proposal, executive
  brief, incident report, meeting minutes, or procurement TOR/technical specifications.
---

# MICTO Document Authoring Workflow

## 1. Select the Right Document Type

Map the user's request to the matching MICTO template ID (bundled in the `micto` CLI; run `micto list` to inspect all options):

| Document Need | Template ID (`micto add <id>`) | `micto-doc` Mode |
| :--- | :--- | :--- |
| External/inter-office correspondence, endorsements, transmittals | `letter` | `letter` |
| Strategic ICT plan, ISSP chapter, annual work plan, migration roadmap | `plan` | `report` |
| Feasibility study, needs assessment, technology evaluation, formal research | `research` | `formal` |
| System architecture, network/VLAN doc, API guide, SOP, deployment runbook | `doc` | `report` |
| Project proposal, budget/AIP justification, new system pitch | `proposal` | `report` |
| Internal LGU memorandum, maintenance notice, policy directive | `memo` | `letter` |
| 1--2 page leadership / Mayor / Sangguniang Bayan decision brief | `brief` | `compact` |
| Outage, security, or data privacy incident & post-mortem report | `incident` | `report` |
| Meeting minutes, TWG record, action item log | `minutes` | `report` |
| Hardware/software procurement Technical Specifications / TOR | `tor` | `report` |

If a requested document does not fit one of the 10 templates verbatim (e.g., Data Sharing Agreement cover brief, Service Level Agreement, User Acceptance Testing sign-off sheet), start from the closest template (`report` or `letter` mode) and adapt the sections cleanly while keeping `micto-doc.sty`.

## 2. Create or Edit the Working Document in `docs/`

Each deliverable lives in its own folder under `docs/<slug>/main.tex`. If the workspace already has your document in `docs/`, edit it directly; to add a new document, scaffold it with:

```powershell
micto add proposal bpls-gateway-upgrade
```

Supported template IDs: `letter`, `plan`, `research`, `doc`, `proposal`, `memo`, `brief`, `incident`, `minutes`, `tor` (run `micto list` to view all templates and presets).

## 3. Gather Missing Facts Before Drafting

Before filling in substantive details, check whether you have:
- Recipient name/office and signatory names (or confirm if placeholders should remain)
- Control number / document code (convention: `MICTO-<TYPE>-<YYYY>-<NNN>`)
- Exact dates, budget figures, technical specs, IP addresses, or statutory basis

Read [LGU & MICTO Conventions](./references/lgu-conventions.md) for Philippine LGU routing lines (`THRU`, `ATTN`, `Noted by`, `Approved by`), Angono municipal office acronyms, and standard ICT legal references.

## 4. Draft, Humanize, and Verify Citations

1. Draft the document following `micto-writing-style`.
2. Format cleanly using `micto-latex-formatting`.
3. If the document cites laws, standards, studies, or external sources, verify every entry using `micto-citations-references`.
4. Run a final pass using `anti-ai-writing` to strip AI clichés, filler, and repetitive cadence.
5. Delete all `\note{...}` template instructions before final build.

## 5. Lint, Compile, and Inspect

Check for leftover `\note{...}` guide notes, `[TBD: ...]`, and unfilled placeholders, then compile (runs `pdflatex` twice so TikZ letterhead overlays, TOC, and `Page X of Y` settle):

```powershell
micto lint docs/<slug>/main.tex
micto build docs/<slug>/main.tex --clean          # builds PDF + editable Word (.docx)
micto build docs/<slug>/main.tex --clean --no-docx # PDF only

# Optional: export Word standalone or exact 1:1 visual pages
micto export docs/<slug>/main.tex          # editable Word (.docx) without running pdflatex
micto export docs/<slug>/main.tex --exact  # exact 1:1 visual pages (300 DPI, non-editable)
```

Live editor preview is preconfigured via `.vscode/settings.json` and `.latexmkrc` (works out of the box with LaTeX Workshop).

Verify:
- Exit code `0` and zero LaTeX errors in the `.log`
- No leftover `[placeholder]` brackets (unless explicitly requested as a blank form)
- Clean page breaks, no clipped letterhead/footer, and balanced signatory blocks
