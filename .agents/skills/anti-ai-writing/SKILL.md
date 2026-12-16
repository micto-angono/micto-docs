---
name: anti-ai-writing
description: >-
  Audits and rewrites drafts to eliminate recognizable AI-generated phrasing,
  cliché vocabulary, mechanical sentence rhythms, and filler prose. Use as a
  mandatory editing pass before finalizing any MICTO report, proposal, letter,
  brief, or research paper—or whenever the user asks to humanize, polish, or
  remove AI patterns from text.
---

# Anti-AI Pattern & Humanization Editing Guide

Run this pass after content is factually complete and before final PDF compilation. The goal is crisp, natural human prose grounded in actual MICTO operations—not generic "AI consultant" copy.

## 1. High-Frequency AI Vocabulary to Cut or Replace

Scan the `.tex` draft and remove or replace these telltale words unless they appear inside a verbatim quote or technical specification:

| Flagged AI Cliché | Natural Replacement |
| :--- | :--- |
| delve / dive into | examine, review, inspect |
| tapestry / landscape / realm | environment, setup, infrastructure, sector |
| testament to / serves as a cornerstone | shows, supports, anchors |
| pivotal / paramount / crucial / vital (when overused) | primary, required, urgent, or drop the adjective entirely |
| foster / spearhead / bolster / elevate / empower | support, lead, strengthen, improve |
| seamlessly / effortlessly / robustly | cleanly, reliably, without downtime |
| leverage / utilize | use |
| comprehensive / holistic / multifaceted | complete, full, end-to-end (or specify exact scope) |
| cutting-edge / state-of-the-art / game-changer / transformative | modern, current, or name the exact version/capability |
| navigate the complexities of | manage, handle, resolve |
| underscore / highlight the importance of | show, confirm, require |
| synergy / ecosystem (when vague) | coordination, joint workflow, platform |

## 2. Structural AI Tells to Fix

1. **Throat-clearing openings:**
   - Delete: *"In today's rapidly evolving digital landscape, local government units face unprecedented challenges..."*
   - Replace with the actual Angono LGU fact: *"Angono's Business Permits and Licensing System currently runs on a single PLDT line with port 5000 exposed directly to the public internet."*
2. **Formulaic antithesis loops ("Not only X, but also Y" / "It is not just X; it is Y"):**
   - Limit to at most once in an entire long report—never use two in the same section. State the point plainly instead.
3. **Em-dash (`---`) addiction:**
   - Replace stacked em-dashes with commas, parentheses, colons, or two separate sentences. Keep em-dashes rare and deliberate.
4. **Forced rule-of-three padding:**
   - AI drafts routinely inflate every point into three adjectives or three parallel nouns (*"reliable, scalable, and resilient"* or *"efficiency, transparency, and accountability"*). Keep only the specific traits you actually prove in the document.
5. **Bold-lead-in bullet bloat:**
   - Do not turn every narrative paragraph into a list of `- **Concept:** Explanation.` bullets. Use connected prose for analysis and arguments; reserve bullet lists for real enumerations, deliverables, steps, or requirements.
6. **Uniform sentence rhythm:**
   - Break up strings of 22-word compound sentences. Mix short direct statements (8--12 words) with measured explanatory sentences (15--24 words).
7. **Hollow summary closers:**
   - Delete: *"In conclusion, by embracing this forward-thinking initiative, the Municipality of Angono paves the way for a brighter digital future."*
   - End with the actual next decision, effective date, or concrete operational outcome.

## 3. Specificity Test (Paragraph Audit)

Pick any paragraph and ask: *"Could this paragraph be copy-pasted unchanged into a proposal for a completely different city or project?"*
- If **yes**, it is filler. Rewrite it with concrete Angono MICTO specifics: exact office names (BPLO, MTO, MBO), real system names, measurable constraints, actual RAs/circulars, or exact timelines—or cut the paragraph.

## 4. Before-and-After Calibration Example

- **AI-style draft:**
  > In today's rapidly evolving digital era, establishing a robust and comprehensive network architecture is not just a technical upgrade—it is a pivotal cornerstone for fostering seamless public service delivery, bolstering cybersecurity resilience, and empowering municipal operations.
- **Clean MICTO rewrite:**
  > Moving the BPLS API behind a dual-ISP firewall and private VLAN eliminates single-line outages during peak renewal periods and closes direct public access to TCP port 5000.

## 5. Final Verification Checklist
- [ ] Zero occurrences of banned AI buzzwords (`delve`, `tapestry`, `cornerstone`, `seamlessly`, `rapidly evolving`, `testament`, `holistic`, `game-changer`).
- [ ] Opening paragraph of every section starts with concrete facts, not generic macro trends.
- [ ] Em-dashes (`---`) appear sparingly (not in every paragraph).
- [ ] Every sentence adds new information, a constraint, a decision, or evidence.
- [ ] Tone matches the target audience (Mayor, BAC, MICTO engineers, or citizen-facing partner).
