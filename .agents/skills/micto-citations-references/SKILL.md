---
name: micto-citations-references
description: >-
  Enforces APA 7th edition citation formatting, Philippine statutory and LGU
  legal citation conventions, and strict zero-fabrication verification for all
  MICTO reports, research studies, proposals, and policy documents. Use whenever
  a document cites laws, government circulars, technical standards, academic
  articles, or external URLs.
---

# MICTO Citations, Legal References & Verification Protocol

## 1. Strict Zero-Fabrication Rule (Non-Negotiable)

Never invent, guess, or "reconstruct from memory" any bibliographic detail:
- **No fabricated DOIs, URLs, publication years, volume/page numbers, or author lists.**
- **No fabricated Republic Act section numbers, DICT Memorandum Circular numbers, NPC Advisory dates, or Angono Municipal Ordinance numbers.**
- If a source is required to support a claim:
  1. Use sources explicitly provided by the user or present in the workspace, OR
  2. Verify the exact title, number, date, and official URL using web search before inserting it.
  3. If a source cannot be verified right now (e.g., an internal Angono Municipal Ordinance not on hand), insert an explicit draft marker—`[VERIFY CITATION: Angono Municipal Ordinance No. ___, Series of ___]`—and notify the user rather than guessing.

## 2. APA 7th Edition Format (Matches `micto-doc.sty`)

Use the `apareferences` environment built into `styles/micto-doc.sty` (automatically applies single-spacing and `0.5in` hanging indents):

```latex
\unnumberedsection{References}
\begin{apareferences}
Author, A. A., \& Author, B. B. (Year). Title of article in sentence case. \textit{Journal Title in Title Case}, \textit{Volume}(Issue), 10--25. \url{https://doi.org/10.xxxx/xxxxx}
\end{apareferences}
```

### In-Text Citations
- Parenthetical: `(Santos, 2024)` or `(Santos \& Cruz, 2024)` or `(Santos et al., 2024)` for 3+ authors.
- Narrative: `Santos (2024)` or `Santos and Cruz (2024)`.
- Direct quotes: always include page or section number, e.g., `(Santos, 2024, p.~15)` or `(Data Privacy Act of 2012, Sec.~20)`.
- Use non-breaking spaces (`~`) in `p.~15`, `Sec.~20`, `No.~10173` so LaTeX never breaks lines awkwardly.

## 3. Philippine Laws, Circulars & Technical Standards

Format Philippine legal and institutional references cleanly and consistently:

- **Republic Act (Reference list):**
  `Data Privacy Act of 2012, Republic Act No. 10173 (2012). \url{https://www.officialgazette.gov.ph/2012/08/15/republic-act-no-10173/}`
  *In-text:* `Republic Act No.~10173 (2012)` or `(Data Privacy Act of 2012, Sec.~20)`.
- **Government Agency Circular / Advisory (NPC, DICT, DBM, COA, DILG):**
  `National Privacy Commission. (2016). \textit{Personal data breach management} (NPC Circular No. 16-03). \url{https://privacy.gov.ph/...}`
  *In-text:* `(National Privacy Commission [NPC], 2016)`, then `(NPC, 2016)`.
- **Municipal Ordinance / Sangguniang Bayan Resolution:**
  `Municipality of Angono, Sangguniang Bayan. (YYYY). \textit{Title of ordinance} (Municipal Ordinance No. YYYY-NNN).`
- **Technical Standards (NIST, ISO/IEC, RFC):**
  `National Institute of Standards and Technology. (2024). \textit{The NIST cybersecurity framework (CSF) 2.0} (NIST CSWP 29). \url{https://doi.org/10.6028/NIST.CSWP.29}`
- **Official Vendor / Open-Source Documentation:**
  `NGINX, Inc. (2025). \textit{Module ngx\_http\_proxy\_module}. \url{https://nginx.org/en/docs/http/ngx_http_proxy_module.html}`

## 4. Reference Hygiene Checklist
- [ ] **1:1 Parity:** Every in-text citation has a matching entry in References, and every entry in References is cited at least once in the body.
- [ ] **Alphabetical order:** Entries inside `apareferences` are sorted A--Z by the first word/surname.
- [ ] **URL wrapping:** Every URL is wrapped in `\url{...}` so `xurl` breaks long links cleanly without overflowing margins.
- [ ] **No unverified AI links:** Every cited law, circular, paper, and URL has been confirmed to exist and actually support the stated claim.
- [ ] **Escaped characters:** Ampersands (`\&`) and underscores (`\_`) outside `\url{...}` are properly escaped.
