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

## 1. Select the Right Template

Map the user's request to the matching master template in `templates/`:

| Document Need | Template File | `micto-doc` Mode |
| :--- | :--- | :--- |
| External/inter-office correspondence, endorsements, transmittals | `templates/01-official-letter.tex` | `letter` |
| Strategic ICT plan, ISSP chapter, annual work plan, migration roadmap | `templates/02-ict-plan.tex` | `report` |
| Feasibility study, needs assessment, technology evaluation, formal research | `templates/03-research-assessment.tex` | `formal` |
| System architecture, network/VLAN doc, API guide, SOP, deployment runbook | `templates/04-technical-documentation.tex` | `report` |
| Project proposal, budget/AIP justification, new system pitch | `templates/05-project-proposal.tex` | `report` |
| Internal LGU memorandum, maintenance notice, policy directive | `templates/06-memorandum.tex` | `letter` |
| 1--2 page leadership / Mayor / Sangguniang Bayan decision brief | `templates/07-executive-brief.tex` | `compact` |
| Outage, security, or data privacy incident & post-mortem report | `templates/08-incident-report.tex` | `report` |
| Meeting minutes, TWG record, action item log | `templates/09-minutes-of-meeting.tex` | `report` |
| Hardware/software procurement Technical Specifications / TOR | `templates/10-technical-specs-tor.tex` | `report` |

If a requested document does not fit one of the 10 templates verbatim (e.g., Data Sharing Agreement cover brief, Service Level Agreement, User Acceptance Testing sign-off sheet), start from the closest template (`report` or `letter` mode) and adapt the sections cleanly while keeping `micto-doc.sty`.

## 2. Scaffold Into `docs/`

Never overwrite master templates in `templates/`. Create a working folder under `docs/<slug>/`:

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
micto build docs/<slug>/main.tex --clean
```

Verify:
- Exit code `0` and zero LaTeX errors in the `.log`
- No leftover `[placeholder]` brackets (unless explicitly requested as a blank form)
- Clean page breaks, no clipped letterhead/footer, and balanced signatory blocks
