# `styles/micto-doc.sty` Quick Reference

## Package Options
```latex
\usepackage[formal]{micto-doc}        % Research / academic rigor (main.tex style)
\usepackage[report]{micto-doc}        % Proposals, plans, tech docs, TOR, minutes, incidents
\usepackage[letter]{micto-doc}        % Official letters and memos
\usepackage[compact]{micto-doc}       % 1-2 page executive briefs
\usepackage[report,noletterhead]{micto-doc} % Print onto pre-printed physical stationery
\usepackage[report,sectionbreaks]{micto-doc}% Force each \section onto a new page
```

## Colors Defined
| Color Name | Hex | Intended Use |
| :--- | :--- | :--- |
| `MictoBlue` | `#3C54A5` | Primary institutional accent (matches `header.png`) |
| `MictoBlueDark` | `#273975` | Headings, title blocks, strong borders |
| `MictoTint` | `#EEF2FA` | Table header rows (`\headrow`), info callout background |
| `TextMuted` | `#475569` | Subtitles, metadata captions, page numbers |
| `RuleGray` | `#94A3B8` | Subtle dividers and listing frames |
| `CodeBg` | `#F5F6F8` | Code block background |
| `WarnAmber` / `WarnAmberBg` | `#92400E` / `#FFFBEB` | Caution boxes (`mictowarn`) |
| `AlertRed` / `AlertRedBg` | `#991B1B` / `#FEF2F2` | Critical alerts (`mictoalert`) |

## Core Macros & Environments
- `\mictodoccode{MICTO-PRP-2026-001}` — Prints control number at bottom-left above the footer.
- `\mictocover{docType}{title}{subtitle}{preparedBy}{submittedTo}{date}{docCode}` — Full formal cover page (keeps official letterhead/footer, suppresses page number).
- `\mictotitleblock{category}{title}{subtitle}` — Compact top header block below letterhead.
- `\begin{mictometa} ... \end{mictometa}` — 4-column metadata grid (`P{0.18}|L|P{0.16}|P{0.24}`).
- `\mictomemoblock{memoNo}{to}{thru}{from}{date}{subject}` — Official LGU memorandum header. Pass `{}` for `thru` to omit the THRU line.
- `\printmictocontents` — Single-spaced Table of Contents on its own page.
- `\unnumberedsection{Title}` / `\unnumberedsubsection{Title}` — Unnumbered heading included in TOC.
- `\mictosignatory{label}{name}{title}{office}` — Single keep-together signature block.
- `\mictosignatorypair{L1}{L2}{L3}{L4}{R1}{R2}{R3}{R4}` — Side-by-side signature pair.
- `\begin{mictoinfo}{Title} ... \end{mictoinfo}` — Blue institutional callout box.
- `\begin{mictowarn}{Title} ... \end{mictowarn}` — Amber warning callout box.
- `\begin{mictoalert}{Title} ... \end{mictoalert}` — Red critical escalation callout box.
- `\begin{apareferences} ... \end{apareferences}` — Hanging-indent APA 7th reference list.
- `\code{...}` / `\urlcode{...}` — Monospace inline code and breakable URLs.
- `\note{...}` — Muted italic draft/template note (delete before final release).

## Page Styles
- `micto` (default): Header banner + Footer banner + Document Code + `Page X of Y`.
- `mictocover`: Header banner + Footer banner + Document Code (NO page number — ideal for cover pages and 1-page letters/memos).
- `empty`: Blank page with no header, footer, or page number.
