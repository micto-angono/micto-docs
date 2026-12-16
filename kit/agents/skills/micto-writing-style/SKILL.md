---
name: micto-writing-style
description: >-
  Guides clear, authoritative institutional and technical writing for MICTO
  (Municipal Information and Communication Technology Office), Municipality of
  Angono, Rizal. Use when drafting, editing, or reviewing letters, memoranda,
  plans, proposals, executive briefs, research studies, SOPs, incident reports,
  meeting minutes, or procurement TORs.
---

# MICTO Institutional & Technical Writing Style

Write for busy public officials, department heads, engineers, and oversight bodies (BAC, COA, MBO, Sangguniang Bayan). Clarity, precision, and accountability beat ornate prose every time.

## 1. Calibrate Tone to the Document Type

| Document Type | Voice & Cadence | Structural Rule |
| :--- | :--- | :--- |
| **Official Letter / Memo** | Courteous, direct, formal Philippine LGU English | **BLUF (Bottom Line Up Front)**: state purpose, request, or directive in the first two sentences. |
| **Executive Brief** | Decisive, concise, plain language | Lead with the decision needed, cost, and risk. Minimize unexplained technical jargon. |
| **Project Proposal / Plan** | Evidence-backed, outcome-focused | Tie every expenditure or activity to a concrete operational bottleneck and measurable target. |
| **Technical Doc / SOP** | Imperative, exact, unambiguous | Use exact commands, IPs, ports, file paths, and verification outputs. One action per step. |
| **Research / Feasibility** | Analytical, balanced, neutral | Compare alternatives fairly using explicit criteria; address trade-offs and counterarguments. |
| **Incident Report** | Factual, chronological, blame-free | Separate verified evidence from assumptions; focus on systemic fixes rather than blaming individuals. |
| **Procurement TOR / Specs** | Neutral, testable, enforceable | Use "shall" for mandatory vendor obligations; avoid brand names unless legally justified. |

## 2. Core Plain-Language Principles

1. **Name concrete actors and actions.**
   - Weak: *It is recommended that network segmentation be implemented to enhance operational posture.*
   - Strong: *MICTO will move the BPLS backend server to private VLAN 220 so external traffic can only enter through the Nginx proxy.*
2. **Use exact numbers, dates, and references.**
   - Prefer `PHP 485,000.00`, `14--16 August 2026`, `99.5% uptime`, `Republic Act No. 10173` over "significant funds," "soon," "high availability," or "applicable laws."
3. **Avoid archaic bureaucratic padding** unless quoting an ordinance or statute verbatim:
   - Replace *"heretofore," "aforementioned," "pursuant to the provisions hereinabove stated," "kindly be advised that"* with plain modern equivalents (*"as stated above," "under Section 4," "please note that"*).
4. **Keep paragraphs purposeful.**
   - One core point per paragraph (3--5 sentences in reports and letters).
   - Use tables for structured comparisons, inventories, schedules, and budgets—never bury 6 rows of budget numbers inside a dense paragraph.
   - Follow every table or figure with at least 2--3 sentences explaining what the reader should take away from it.
5. **Philippine Institutional Standards:**
   - Currency: `PHP 1,250,000.00` (consistent across prose and tables).
   - Dates: `DD Month YYYY` (e.g., `16 December 2026`) in letters, cover pages, and narrative prose; `YYYY-MM-DD` inside logs, incident timelines, and compact tables.
   - Time zone: `PHT` (Philippine Standard Time) when specifying maintenance windows or incident timestamps.
   - First use of an acronym: spell it out once, e.g., `Business Permits and Licensing Office (BPLO)`, then use `BPLO` consistently.

## 3. Pre-Release Clarity Check
- Can a reader identify the purpose or requested decision within 15 seconds?
- Does every claim have a factual, operational, or legal basis?
- Are all responsibilities assigned to a named office or role with a target date?
- Have all vague adjectives ("very," "significantly," "seamless," "world-class") been replaced with concrete facts?
