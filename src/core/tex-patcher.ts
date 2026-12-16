import type { SignatoryInfo } from './config.js';
import type { TemplateEntry } from './manifest.js';

export interface PatchTexOptions {
  template: TemplateEntry;
  docCode: string;
  date?: Date;
  letterhead?: boolean;
  title?: string;
  signatory?: SignatoryInfo;
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
];

export function formatOfficialDate(date: Date = new Date()): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = MONTHS[date.getMonth()] ?? 'January';
  const year = date.getFullYear();
  return `${day} ${month} ${year}`;
}

function escapeLatexText(value: string): string {
  return value
    .replace(/\\/g, '\\textbackslash{}')
    .replace(/([&%$#_{}])/g, '\\$1')
    .replace(/~/g, '\\textasciitilde{}')
    .replace(/\^/g, '\\textasciicircum{}');
}

/**
 * Applies LaTeX-safe metadata substitutions to a copied template without
 * requiring non-LaTeX template delimiters in the master .tex files.
 */
export function patchTemplateTex(source: string, opts: PatchTexOptions): string {
  let content = source;

  // 0. Ensure relative styles/ search path exists so LaTeX Workshop / raw pdflatex works without TEXINPUTS
  if (!/\\input@path/.test(content)) {
    content = content.replace(
      /\\usepackage(?:\[[^\]]*\])?\{micto-doc\}/,
      (match) =>
        `\\makeatletter\\def\\input@path{{../../styles/}{../styles/}{styles/}}\\makeatother\n${match}`
    );
  }

  // 1. Replace default template control number (e.g. MICTO-PRP-2026-001)
  const defaultCodePattern = new RegExp(
    `MICTO-${opts.template.codePrefix}-\\d{4}-\\d{3}`,
    'g'
  );
  content = content.replace(defaultCodePattern, opts.docCode);

  // 2. Replace [DD Month YYYY] date placeholders with current formatted date
  const formattedDate = formatOfficialDate(opts.date);
  content = content.replace(/\[DD Month YYYY\]/g, formattedDate);

  // 3. Inject noletterhead option when configured for pre-printed stationery
  if (opts.letterhead === false) {
    content = content.replace(
      /\\usepackage(?:\[([^\]]*)\])?\{micto-doc\}/,
      (_match, existingOpts: string | undefined) => {
        if (!existingOpts || existingOpts.trim() === '') {
          return '\\usepackage[noletterhead]{micto-doc}';
        }
        if (existingOpts.split(',').map((o) => o.trim()).includes('noletterhead')) {
          return `\\usepackage[${existingOpts}]{micto-doc}`;
        }
        return `\\usepackage[${existingOpts},noletterhead]{micto-doc}`;
      }
    );
  }

  // 4. Optional custom document PDF title
  if (opts.title && opts.title.trim().length > 0) {
    const safeTitle = escapeLatexText(opts.title.trim());
    content = content.replace(/pdftitle=\{[^}]*\}/, `pdftitle={${safeTitle}}`);
  }

  // 5. Optional default signatory substitution
  if (opts.signatory?.name && opts.signatory.name.trim().length > 0) {
    const safeName = escapeLatexText(opts.signatory.name.trim());
    content = content.replace(/\[FULL NAME OF SIGNATORY\]/g, safeName);
    content = content.replace(/\[FULL NAME OF MICTO HEAD \/ SIGNATORY\]/g, safeName);
  }
  if (opts.signatory?.title && opts.signatory.title.trim().length > 0) {
    const safeTitle = escapeLatexText(opts.signatory.title.trim());
    content = content.replace(
      /\[Position Title, e\.g\., Information Technology Officer \/ MICTO Head\]/g,
      safeTitle
    );
  }

  return content;
}
