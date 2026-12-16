---
name: micto-latex-formatting
description: >-
  Enforces LaTeX formatting, typography, official MICTO letterhead placement,
  APA-style tables and figures, TikZ diagrams, and clean PDF compilation using
  styles/micto-doc.sty. Use whenever writing, editing, debugging, or styling
  any .tex file in the MICTO documentation kit.
---

# MICTO LaTeX Formatting Standards

All documents in this workspace use `styles/micto-doc.sty`, derived from `main.tex` (A4 paper, Helvetica sans-serif, Roman-numeral sections, APA-style captions/tables) and branded with `assets/header.png` and `assets/footer.png`.

See [Style Package Reference](./references/style-reference.md) for the complete macro and option catalog.

## 1. Choosing Package Options
- `\usepackage[formal]{micto-doc}` — Research, feasibility studies, academic-grade reports (`12pt`, double-spaced body, `1cm` paragraph indent, centered uppercase Roman sections starting on new pages).
- `\usepackage[report]{micto-doc}` — Proposals, plans, technical docs, incident reports, minutes, TORs (`11pt`, `1.2` spacing, flush-left bold blue uppercase Roman sections, continuous flow without forced page breaks).
- `\usepackage[letter]{micto-doc}` — Official letters and memos (`11pt`, single-spaced, `0pt` indent, `8pt` paragraph gap).
- `\usepackage[compact]{micto-doc}` — 1--2 page executive briefs (`10pt`, `0.78in` side margins, tight spacing).
- Optional modifiers: `sectionbreaks` (force `\clearpage` before every `\section`), `continuous` (disable `\clearpage`), `noletterhead` (omit `header.png`/`footer.png` when printing onto pre-printed official stationery).

## 2. Letterhead, Footer, and Page Numbers
- Never manually insert `header.png` or `footer.png` inside the document body—`micto-doc.sty` overlays them automatically at exact page coordinates (`5mm` top/bottom margin, `196mm` width) so body margins stay undisturbed.
- Set `\mictodoccode{MICTO-XXX-YYYY-NNN}` in the preamble to print the document control code cleanly at bottom-left above the footer.
- On 1-page letters or memos, place `\thispagestyle{mictocover}` right after `\begin{document}` to hide `Page 1 of 1` while keeping the official header and footer. Remove it if the document runs onto page 2.
- Always compile **twice** (`scripts/build.ps1` does this automatically) so TikZ overlays and `Page X of Y` settle into place.

## 3. Tables, Figures, and Callouts
- **APA-style captions:** Place table captions *above* the table (`\caption{...}\label{tab:...}`) and figure captions *above* the figure (matching `main.tex` and `micto-doc.sty` setup).
- **Use `tabularx` with `\textwidth`:** Use `L` for flexible left-aligned columns, `P{...}` for fixed-width left-aligned columns, `R{...}` for right-aligned currency/numbers, and `C{...}` for centered short codes. Always apply `\headrow` on header rows.
- **Escape LaTeX special characters** inside tables and prose: `\&`, `\%`, `\_`, `\#`, `\$`. Never leave raw `&` inside table cell text.
- **Inline code & URLs:** Wrap commands, hostnames, IPs, and filenames in `\code{...}`, and raw URLs/endpoints in `\urlcode{...}` or `\url{...}` so `xurl` wraps long strings cleanly without overfull boxes.
- **Callouts:** Use `mictoinfo` (neutral highlight/snapshot), `mictowarn` (procurement/rollback caution), and `mictoalert` (critical security/privacy escalation). Use sparingly—at most 1--2 per page.

## 4. TikZ Diagrams & Code Listings
- Wrap wide TikZ figures in `\resizebox{0.95\textwidth}{!}{...}` with `\singlespacing` so diagrams never overflow margins.
- Keep diagrams clean: use `MictoBlue`, `MictoBlueDark`, `MictoTint`, `ZoneGray`, `WarnAmber`, and `AlertRed`. Avoid rainbow palettes or cluttered overlapping arrows.
- Never place real passwords, API keys, or sensitive personal data inside `lstlisting` blocks—sanitize them with placeholders.

## 5. Layout Hygiene & Visual QA
- Never let a signatory block split across two pages (`\mictosignatory` and `\mictosignatorypair` use `\needspace` and `minipage` to keep them intact).
- Watch the `.log` file for `Overfull \hbox` (> 5pt) or undefined references (`??`).
- When creating a new layout or diagram, convert the PDF with `pdftoppm -png -r 150` and inspect the rendered PNGs to verify zero overlap with the header or footer banners.
