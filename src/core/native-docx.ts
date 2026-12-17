import { spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createZipBuffer, type ZipEntry } from './zip.js';

export type MictoDocMode = 'formal' | 'report' | 'letter' | 'compact';

export interface NativeDocxOptions {
  texPath: string;
  outputPath: string;
  assetsDir: string;
  stylesDir: string;
}

export interface NativeDocxResult {
  outputPath: string;
  mode: MictoDocMode;
  sections: number;
  tables: number;
  figures: number;
}

// Official MICTO Angono LGU palette (matching styles/micto-doc.sty)
const COLORS: Record<string, string> = {
  MictoBlue: '3C54A5',
  MictoBlueDark: '273975',
  MictoTint: 'EEF2FA',
  RuleGray: '94A3B8',
  TextMuted: '475569',
  CodeBg: 'F5F6F8',
  AlertRed: '991B1B',
  AlertRedBg: 'FEF2F2',
  WarnAmber: '92400E',
  WarnAmberBg: 'FFFBEB',
  ZoneGray: 'F8FAFC',
  OkGreen: '166534',
  OkGreenBg: 'F0FDF4',
  black: '000000',
  white: 'FFFFFF',
  gray: '64748B'
};

const FONT_SANS = 'Arial';
const FONT_MONO = 'Consolas';

// Exact A4 geometry in twips (1 inch = 1440 twips, 1 mm = 56.6929 twips) and EMU (1 mm = 36000 EMU)
const A4_WIDTH_TWIPS = 11906;
const A4_HEIGHT_TWIPS = 16838;
const A4_WIDTH_EMU = 7560000;
const A4_HEIGHT_EMU = 10692000;
const BANNER_WIDTH_EMU = 7056000; // 196mm (matching \mictobannerwidth)
const BANNER_MARGIN_EMU = 180000; // 5mm (matching yshift=±5mm)
const BANNER_X_EMU = Math.round((A4_WIDTH_EMU - BANNER_WIDTH_EMU) / 2); // 7mm centered

interface DocMeta {
  mode: MictoDocMode;
  fontSizePt: number;
  letterhead: boolean;
  sectionBreaks: boolean;
  docCode: string;
  title: string;
  suppressFirstPageNum: boolean;
}

interface InlineStyle {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  mono?: boolean;
  color?: string;
  sizeHalfPt?: number;
  uppercase?: boolean;
}

interface MediaAsset {
  relId: string;
  fileName: string;
  ext: string;
  data: Buffer;
  widthPx: number;
  heightPx: number;
}

interface BuildContext {
  meta: DocMeta;
  texDir: string;
  assetsDir: string;
  stylesDir: string;
  contentWidthTwips: number;
  sectionCount: number;
  subsectionCount: number;
  tableCount: number;
  figureCount: number;
  listingCount: number;
  nextDrawingId: number;
  media: MediaAsset[];
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toRoman(num: number): string {
  const pairs: Array<[number, string]> = [
    [1000, 'M'],
    [900, 'CM'],
    [500, 'D'],
    [400, 'CD'],
    [100, 'C'],
    [90, 'XC'],
    [50, 'L'],
    [40, 'XL'],
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I']
  ];
  let n = Math.max(1, num);
  let out = '';
  for (const [val, sym] of pairs) {
    while (n >= val) {
      out += sym;
      n -= val;
    }
  }
  return out;
}

function toAlpha(num: number): string {
  let n = Math.max(1, num);
  let out = '';
  while (n > 0) {
    n--;
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26);
  }
  return out;
}

function readImageDimensions(buf: Buffer, ext: string): { width: number; height: number } {
  // PNG header: IHDR width at offset 16, height at offset 20 (big-endian uint32)
  if (ext === 'png' && buf.length >= 24 && buf.readUInt32BE(0) === 0x89504e47) {
    return {
      width: buf.readUInt32BE(16),
      height: buf.readUInt32BE(20)
    };
  }
  // JPEG SOF0/SOF2 scan
  if ((ext === 'jpg' || ext === 'jpeg') && buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) break;
      const marker = buf[i + 1]!;
      const len = buf.readUInt16BE(i + 2);
      if (marker === 0xc0 || marker === 0xc2) {
        return {
          height: buf.readUInt16BE(i + 5),
          width: buf.readUInt16BE(i + 7)
        };
      }
      if (len < 2) break;
      i += 2 + len;
    }
  }
  return { width: 1200, height: 600 };
}

function resolveColor(name: string | undefined): string | undefined {
  if (!name) return undefined;
  const trimmed = name.trim();
  if (COLORS[trimmed]) return COLORS[trimmed];
  if (/^[0-9A-Fa-f]{6}$/.test(trimmed)) return trimmed.toUpperCase();
  if (trimmed.startsWith('gray!')) return 'E5E7EB';
  return undefined;
}

/**
 * Strips unescaped % LaTeX comments while keeping lstlisting bodies intact.
 */
function stripCommentsPreservingListings(source: string): string {
  const lines = source.split(/\r?\n/);
  const out: string[] = [];
  let inListing = false;

  for (const line of lines) {
    if (!inListing && /\\begin\{lstlisting\}/.test(line)) {
      inListing = true;
      out.push(line);
      continue;
    }
    if (inListing) {
      out.push(line);
      if (/\\end\{lstlisting\}/.test(line)) {
        inListing = false;
      }
      continue;
    }

    let cut = line.length;
    for (let i = 0; i < line.length; i++) {
      if (line[i] === '%' && (i === 0 || line[i - 1] !== '\\')) {
        cut = i;
        break;
      }
    }
    const stripped = line.slice(0, cut);
    // Keep blank lines (paragraph separators), drop lines that were comment-only
    if (cut === 0) {
      continue;
    }
    out.push(stripped);
  }

  return out.join('\n');
}

function skipWhitespace(src: string, pos: number): number {
  while (pos < src.length && (src[pos] === ' ' || src[pos] === '\t' || src[pos] === '\n' || src[pos] === '\r')) {
    pos++;
  }
  return pos;
}

function readBalancedGroup(
  src: string,
  pos: number,
  openChar: '{' | '[',
  closeChar: '}' | ']'
): { value: string; nextPos: number } | null {
  const start = skipWhitespace(src, pos);
  if (start >= src.length || src[start] !== openChar) {
    return null;
  }

  let depth = 0;
  let i = start;
  while (i < src.length) {
    const ch = src[i]!;
    if (ch === '\\' && i + 1 < src.length) {
      i += 2;
      continue;
    }
    if (ch === openChar) {
      depth++;
    } else if (ch === closeChar) {
      depth--;
      if (depth === 0) {
        return {
          value: src.slice(start + 1, i),
          nextPos: i + 1
        };
      }
    }
    i++;
  }

  return null;
}

function readBraceArg(src: string, pos: number): { value: string; nextPos: number } | null {
  return readBalancedGroup(src, pos, '{', '}');
}

function readOptArg(src: string, pos: number): { value: string; nextPos: number } | null {
  return readBalancedGroup(src, pos, '[', ']');
}

function readEnvironmentBody(
  src: string,
  afterBeginPos: number,
  envName: string
): { body: string; nextPos: number } | null {
  const beginTag = `\\begin{${envName}}`;
  const endTag = `\\end{${envName}}`;
  let depth = 1;
  let i = afterBeginPos;

  while (i < src.length) {
    const nextBegin = src.indexOf(beginTag, i);
    const nextEnd = src.indexOf(endTag, i);
    if (nextEnd === -1) {
      return null;
    }
    if (nextBegin !== -1 && nextBegin < nextEnd) {
      depth++;
      i = nextBegin + beginTag.length;
    } else {
      depth--;
      if (depth === 0) {
        return {
          body: src.slice(afterBeginPos, nextEnd),
          nextPos: nextEnd + endTag.length
        };
      }
      i = nextEnd + endTag.length;
    }
  }
  return null;
}

function parsePreamble(rawTex: string): DocMeta {
  const docStart = rawTex.indexOf('\\begin{document}');
  const preamble = docStart === -1 ? rawTex : rawTex.slice(0, docStart);

  let fontSizePt = 11;
  const docClassMatch = preamble.match(/\\documentclass(?:\[([^\]]*)\])?\{/);
  if (docClassMatch?.[1]) {
    const ptMatch = docClassMatch[1].match(/\b(10|11|12)pt\b/);
    if (ptMatch?.[1]) {
      fontSizePt = Number(ptMatch[1]);
    }
  }

  let mode: MictoDocMode = 'report';
  let letterhead = true;
  let sectionBreaks = false;

  const pkgMatch = preamble.match(/\\usepackage(?:\[([^\]]*)\])?\{micto-doc\}/);
  if (pkgMatch?.[1]) {
    const opts = pkgMatch[1].split(',').map((o) => o.trim());
    if (opts.includes('formal')) {
      mode = 'formal';
      sectionBreaks = true;
    } else if (opts.includes('letter')) {
      mode = 'letter';
      sectionBreaks = false;
    } else if (opts.includes('compact')) {
      mode = 'compact';
      sectionBreaks = false;
    } else if (opts.includes('report')) {
      mode = 'report';
      sectionBreaks = false;
    }
    if (opts.includes('continuous')) sectionBreaks = false;
    if (opts.includes('sectionbreaks')) sectionBreaks = true;
    if (opts.includes('noletterhead')) letterhead = false;
  }

  const codeMatch = preamble.match(/\\mictodoccode\{([^}]*)\}/);
  const docCode = codeMatch?.[1]?.trim() ?? '';

  const titleMatch = preamble.match(/pdftitle=\{([^}]*)\}/);
  const title = titleMatch?.[1]?.trim() ?? 'MICTO Document';

  return {
    mode,
    fontSizePt,
    letterhead,
    sectionBreaks,
    docCode,
    title,
    suppressFirstPageNum: false
  };
}

function makeRunProps(style: InlineStyle, baseHalfPt: number): string {
  const font = style.mono ? FONT_MONO : FONT_SANS;
  const size = style.sizeHalfPt ?? baseHalfPt;
  // Strict ECMA-376 CT_RPr sequence: rFonts -> b -> bCs -> i -> iCs -> color -> sz -> szCs -> u -> shd
  const parts: string[] = [
    `<w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:eastAsia="${font}" w:cs="${font}"/>`
  ];
  if (style.bold) parts.push('<w:b/>', '<w:bCs/>');
  if (style.italic) parts.push('<w:i/>', '<w:iCs/>');
  if (style.color) parts.push(`<w:color w:val="${style.color}"/>`);
  parts.push(`<w:sz w:val="${size}"/>`, `<w:szCs w:val="${size}"/>`);
  if (style.underline) parts.push('<w:u w:val="single"/>');
  if (style.mono) parts.push(`<w:shd w:val="clear" w:color="auto" w:fill="${COLORS.CodeBg}"/>`);
  return `<w:rPr>${parts.join('')}</w:rPr>`;
}

function makeTextRun(text: string, style: InlineStyle, baseHalfPt: number): string {
  if (!text) return '';
  const finalText = style.uppercase ? text.toUpperCase() : text;
  const preserve = /^\s|\s$|\s{2,}/.test(finalText) ? ' xml:space="preserve"' : '';
  return `<w:r>${makeRunProps(style, baseHalfPt)}<w:t${preserve}>${escapeXml(finalText)}</w:t></w:r>`;
}

/**
 * Converts LaTeX inline markup into WordprocessingML <w:r> elements.
 */
function renderInlineRuns(
  tex: string,
  baseStyle: InlineStyle,
  baseHalfPt: number
): { xml: string; hasRightTab: boolean } {
  let xml = '';
  let textBuf = '';
  let hasRightTab = false;
  let curStyle: InlineStyle = { ...baseStyle };

  const flushText = (): void => {
    if (textBuf.length > 0) {
      // Collapse runs of whitespace/newlines to a single space
      const normalized = textBuf.replace(/[ \t\r\n]+/g, ' ');
      xml += makeTextRun(normalized, curStyle, baseHalfPt);
      textBuf = '';
    }
  };

  let i = 0;
  while (i < tex.length) {
    const ch = tex[i]!;

    // Smart typography conversions
    if (ch === '~') {
      textBuf += '\u00A0';
      i++;
      continue;
    }
    if (ch === '-' && tex.slice(i, i + 3) === '---') {
      textBuf += '\u2014';
      i += 3;
      continue;
    }
    if (ch === '-' && tex.slice(i, i + 2) === '--') {
      textBuf += '\u2013';
      i += 2;
      continue;
    }
    if (ch === '`' && tex[i + 1] === '`') {
      textBuf += '\u201C';
      i += 2;
      continue;
    }
    if (ch === "'" && tex[i + 1] === "'") {
      textBuf += '\u201D';
      i += 2;
      continue;
    }

    // Bare brace group: { ... } (may contain switches like {\footnotesize\color{TextMuted} ...})
    if (ch === '{') {
      const grp = readBraceArg(tex, i);
      if (grp) {
        flushText();
        const inner = renderInlineRuns(grp.value, curStyle, baseHalfPt);
        xml += inner.xml;
        if (inner.hasRightTab) hasRightTab = true;
        i = grp.nextPos;
        continue;
      }
    }

    if (ch !== '\\') {
      textBuf += ch;
      i++;
      continue;
    }

    // Backslash escape or command
    const next = tex[i + 1];
    if (!next) {
      i++;
      continue;
    }

    // Line break: \\ or \\[dist]
    if (next === '\\') {
      flushText();
      xml += '<w:r><w:br/></w:r>';
      i += 2;
      const opt = readOptArg(tex, i);
      if (opt) i = opt.nextPos;
      continue;
    }

    // Single-character escapes: \& \% \_ \# \$ \{ \} \space
    if ('&%_#${} '.includes(next)) {
      textBuf += next === ' ' ? ' ' : next;
      i += 2;
      continue;
    }

    // Read command name
    const cmdMatch = tex.slice(i + 1).match(/^([a-zA-Z@]+)\*?/);
    if (!cmdMatch) {
      i += 2;
      continue;
    }

    const cmd = cmdMatch[1]!;
    let pos = i + 1 + cmdMatch[0].length;

    // Inline formatting commands with 1 brace argument
    if (cmd === 'textbf' || cmd === 'bf') {
      const arg = readBraceArg(tex, pos);
      if (arg) {
        flushText();
        const inner = renderInlineRuns(arg.value, { ...curStyle, bold: true }, baseHalfPt);
        xml += inner.xml;
        if (inner.hasRightTab) hasRightTab = true;
        i = arg.nextPos;
        continue;
      }
    }
    if (cmd === 'textit' || cmd === 'emph' || cmd === 'textsl') {
      const arg = readBraceArg(tex, pos);
      if (arg) {
        flushText();
        const inner = renderInlineRuns(arg.value, { ...curStyle, italic: true }, baseHalfPt);
        xml += inner.xml;
        if (inner.hasRightTab) hasRightTab = true;
        i = arg.nextPos;
        continue;
      }
    }
    if (cmd === 'underline') {
      const arg = readBraceArg(tex, pos);
      if (arg) {
        flushText();
        const inner = renderInlineRuns(arg.value, { ...curStyle, underline: true }, baseHalfPt);
        xml += inner.xml;
        if (inner.hasRightTab) hasRightTab = true;
        i = arg.nextPos;
        continue;
      }
    }
    if (cmd === 'texttt' || cmd === 'code' || cmd === 'urlcode' || cmd === 'url' || cmd === 'nolinkurl') {
      const arg = readBraceArg(tex, pos);
      if (arg) {
        flushText();
        const monoStyle: InlineStyle =
          cmd === 'url'
            ? { ...curStyle, color: COLORS.MictoBlue, underline: true }
            : { ...curStyle, mono: true, sizeHalfPt: Math.max(16, (curStyle.sizeHalfPt ?? baseHalfPt) - 2) };
        xml += makeTextRun(arg.value.replace(/\\([&%_#{}])/g, '$1'), monoStyle, baseHalfPt);
        i = arg.nextPos;
        continue;
      }
    }
    if (cmd === 'href') {
      const urlArg = readBraceArg(tex, pos);
      const labelArg = urlArg ? readBraceArg(tex, urlArg.nextPos) : null;
      if (urlArg && labelArg) {
        flushText();
        const inner = renderInlineRuns(
          labelArg.value,
          { ...curStyle, color: COLORS.MictoBlue, underline: true },
          baseHalfPt
        );
        xml += inner.xml;
        i = labelArg.nextPos;
        continue;
      }
    }
    if (cmd === 'textcolor') {
      const colArg = readBraceArg(tex, pos);
      const txtArg = colArg ? readBraceArg(tex, colArg.nextPos) : null;
      if (colArg && txtArg) {
        flushText();
        const inner = renderInlineRuns(
          txtArg.value,
          { ...curStyle, color: resolveColor(colArg.value) ?? curStyle.color },
          baseHalfPt
        );
        xml += inner.xml;
        i = txtArg.nextPos;
        continue;
      }
    }
    if (cmd === 'MakeUppercase') {
      const arg = readBraceArg(tex, pos);
      if (arg) {
        flushText();
        const inner = renderInlineRuns(arg.value, { ...curStyle, uppercase: true }, baseHalfPt);
        xml += inner.xml;
        i = arg.nextPos;
        continue;
      }
    }
    if (cmd === 'note') {
      const arg = readBraceArg(tex, pos);
      if (arg) {
        flushText();
        const inner = renderInlineRuns(
          arg.value,
          { ...curStyle, italic: true, color: COLORS.TextMuted },
          baseHalfPt
        );
        xml += inner.xml;
        i = arg.nextPos;
        continue;
      }
    }
    if (cmd === 'textbackslash') {
      textBuf += '\\';
      const empty = readBraceArg(tex, pos);
      i = empty ? empty.nextPos : pos;
      continue;
    }
    if (cmd === 'textasciitilde') {
      textBuf += '~';
      const empty = readBraceArg(tex, pos);
      i = empty ? empty.nextPos : pos;
      continue;
    }
    if (cmd === 'textasciicircum') {
      textBuf += '^';
      const empty = readBraceArg(tex, pos);
      i = empty ? empty.nextPos : pos;
      continue;
    }
    if (cmd === 'hfill') {
      flushText();
      hasRightTab = true;
      xml += '<w:r><w:tab/></w:r>';
      i = pos;
      continue;
    }
    if (cmd === 'hspace' || cmd === 'quad' || cmd === 'qquad') {
      if (cmd === 'hspace') {
        const arg = readBraceArg(tex, pos);
        pos = arg ? arg.nextPos : pos;
      }
      textBuf += '  ';
      i = pos;
      continue;
    }
    if (cmd === 'rule') {
      const liftOpt = readOptArg(tex, pos);
      if (liftOpt) pos = liftOpt.nextPos;
      const wArg = readBraceArg(tex, pos);
      const hArg = wArg ? readBraceArg(tex, wArg.nextPos) : null;
      i = hArg ? hArg.nextPos : wArg ? wArg.nextPos : pos;
      continue;
    }
    if (cmd === 'fontsize' || cmd === 'addtolength') {
      const a1 = readBraceArg(tex, pos);
      const a2 = a1 ? readBraceArg(tex, a1.nextPos) : null;
      i = a2 ? a2.nextPos : a1 ? a1.nextPos : pos;
      continue;
    }
    if (cmd === 'raisebox') {
      const lift = readBraceArg(tex, pos);
      let p = lift ? lift.nextPos : pos;
      const opt1 = readOptArg(tex, p);
      if (opt1) p = opt1.nextPos;
      const opt2 = readOptArg(tex, p);
      if (opt2) p = opt2.nextPos;
      const content = readBraceArg(tex, p);
      if (content) {
        flushText();
        const inner = renderInlineRuns(content.value, curStyle, baseHalfPt);
        xml += inner.xml;
        i = content.nextPos;
        continue;
      }
      i = p;
      continue;
    }
    if (cmd === 'makebox' || cmd === 'framebox') {
      let p = pos;
      const opt1 = readOptArg(tex, p);
      if (opt1) p = opt1.nextPos;
      const opt2 = readOptArg(tex, p);
      if (opt2) p = opt2.nextPos;
      const content = readBraceArg(tex, p);
      if (content) {
        flushText();
        const inner = renderInlineRuns(content.value, curStyle, baseHalfPt);
        xml += inner.xml;
        i = content.nextPos;
        continue;
      }
      i = p;
      continue;
    }
    if (cmd === 'resizebox') {
      const a1 = readBraceArg(tex, pos);
      const a2 = a1 ? readBraceArg(tex, a1.nextPos) : null;
      const content = a2 ? readBraceArg(tex, a2.nextPos) : null;
      if (content) {
        flushText();
        const inner = renderInlineRuns(content.value, curStyle, baseHalfPt);
        xml += inner.xml;
        i = content.nextPos;
        continue;
      }
      i = a2 ? a2.nextPos : pos;
      continue;
    }
    if (cmd === 'scalebox') {
      const factor = readBraceArg(tex, pos);
      let p = factor ? factor.nextPos : pos;
      const opt = readOptArg(tex, p);
      if (opt) p = opt.nextPos;
      const content = readBraceArg(tex, p);
      if (content) {
        flushText();
        const inner = renderInlineRuns(content.value, curStyle, baseHalfPt);
        xml += inner.xml;
        i = content.nextPos;
        continue;
      }
      i = p;
      continue;
    }
    if (cmd === 'parbox') {
      const opt = readOptArg(tex, pos);
      if (opt) pos = opt.nextPos;
      const wArg = readBraceArg(tex, pos);
      const bodyArg = wArg ? readBraceArg(tex, wArg.nextPos) : null;
      if (bodyArg) {
        flushText();
        const inner = renderInlineRuns(bodyArg.value, curStyle, baseHalfPt);
        xml += inner.xml;
        i = bodyArg.nextPos;
        continue;
      }
    }

    // Style switch commands inside groups
    if (cmd === 'color') {
      const colArg = readBraceArg(tex, pos);
      if (colArg) {
        flushText();
        curStyle = { ...curStyle, color: resolveColor(colArg.value) ?? curStyle.color };
        i = colArg.nextPos;
        continue;
      }
    }
    if (cmd === 'bfseries') {
      flushText();
      curStyle = { ...curStyle, bold: true };
      i = pos;
      continue;
    }
    if (cmd === 'itshape') {
      flushText();
      curStyle = { ...curStyle, italic: true };
      i = pos;
      continue;
    }
    if (cmd === 'ttfamily') {
      flushText();
      curStyle = { ...curStyle, mono: true };
      i = pos;
      continue;
    }
    if (cmd === 'footnotesize' || cmd === 'scriptsize' || cmd === 'tiny') {
      flushText();
      curStyle = { ...curStyle, sizeHalfPt: Math.max(18, baseHalfPt - 2) };
      i = pos;
      continue;
    }
    if (cmd === 'small') {
      flushText();
      curStyle = { ...curStyle, sizeHalfPt: Math.max(19, baseHalfPt - 2) };
      i = pos;
      continue;
    }
    if (cmd === 'normalsize') {
      flushText();
      curStyle = { ...curStyle, sizeHalfPt: baseHalfPt };
      i = pos;
      continue;
    }
    if (cmd === 'large') {
      flushText();
      curStyle = { ...curStyle, sizeHalfPt: baseHalfPt + 4 };
      i = pos;
      continue;
    }
    if (cmd === 'Large') {
      flushText();
      curStyle = { ...curStyle, sizeHalfPt: baseHalfPt + 8 };
      i = pos;
      continue;
    }
    if (cmd === 'LARGE') {
      flushText();
      curStyle = { ...curStyle, sizeHalfPt: baseHalfPt + 12 };
      i = pos;
      continue;
    }

    // Commands to ignore cleanly (layout hints, labels, references)
    if (
      cmd === 'noindent' ||
      cmd === 'centering' ||
      cmd === 'raggedright' ||
      cmd === 'raggedleft' ||
      cmd === 'singlespacing' ||
      cmd === 'doublespacing' ||
      cmd === 'normalfont' ||
      cmd === 'sffamily' ||
      cmd === 'relax' ||
      cmd === 'par' ||
      cmd === 'newline' ||
      cmd === 'phantomsection' ||
      cmd === 'vfill' ||
      cmd === 'medskip' ||
      cmd === 'bigskip' ||
      cmd === 'smallskip' ||
      cmd === 'selectfont' ||
      cmd === 'hrule' ||
      cmd === 'hrulefill'
    ) {
      if (cmd === 'newline') {
        flushText();
        xml += '<w:r><w:br/></w:r>';
      }
      i = pos;
      continue;
    }

    if (
      cmd === 'label' ||
      cmd === 'setstretch' ||
      cmd === 'vspace' ||
      cmd === 'setlength' ||
      cmd === 'renewcommand' ||
      cmd === 'thispagestyle' ||
      cmd === 'pagestyle' ||
      cmd === 'needspace' ||
      cmd === 'rowcolor'
    ) {
      const arg1 = readBraceArg(tex, pos);
      pos = arg1 ? arg1.nextPos : pos;
      if (cmd === 'setlength' || cmd === 'renewcommand') {
        const arg2 = readBraceArg(tex, pos);
        pos = arg2 ? arg2.nextPos : pos;
      }
      i = pos;
      continue;
    }

    if (cmd === 'ref' || cmd === 'pageref' || cmd === 'cite' || cmd === 'parencite' || cmd === 'textcite') {
      const arg = readBraceArg(tex, pos);
      if (arg) {
        textBuf += `[${arg.value}]`;
        i = arg.nextPos;
        continue;
      }
    }

    // Fallback: skip unknown command name and consume nothing else
    i = pos;
  }

  flushText();
  return { xml, hasRightTab };
}

interface ParagraphOpts {
  align?: 'left' | 'center' | 'right' | 'both';
  spaceBefore?: number;
  spaceAfter?: number;
  lineSpacing?: number; // 240 = single, 288 = 1.2, 480 = double
  firstLineIndent?: number;
  hangingIndent?: number;
  leftIndent?: number;
  keepNext?: boolean;
  keepLines?: boolean;
  pageBreakBefore?: boolean;
  styleId?: string;
  numId?: number;
  ilvl?: number;
  bottomBorder?: { color: string; sz: number };
  topBorder?: { color: string; sz: number };
  rightTabPos?: number;
}

function makeParagraph(runsXml: string, opts: ParagraphOpts = {}): string {
  const pPr: string[] = [];
  if (opts.styleId) pPr.push(`<w:pStyle w:val="${opts.styleId}"/>`);
  if (opts.keepNext) pPr.push('<w:keepNext/>');
  if (opts.keepLines) pPr.push('<w:keepLines/>');
  if (opts.pageBreakBefore) pPr.push('<w:pageBreakBefore/>');
  if (opts.numId !== undefined) {
    pPr.push(`<w:numPr><w:ilvl w:val="${opts.ilvl ?? 0}"/><w:numId w:val="${opts.numId}"/></w:numPr>`);
  }
  if (opts.topBorder || opts.bottomBorder) {
    const bParts: string[] = [];
    if (opts.topBorder) {
      bParts.push(`<w:top w:val="single" w:sz="${opts.topBorder.sz}" w:space="6" w:color="${opts.topBorder.color}"/>`);
    }
    if (opts.bottomBorder) {
      bParts.push(`<w:bottom w:val="single" w:sz="${opts.bottomBorder.sz}" w:space="6" w:color="${opts.bottomBorder.color}"/>`);
    }
    pPr.push(`<w:pBdr>${bParts.join('')}</w:pBdr>`);
  }
  if (opts.rightTabPos !== undefined) {
    pPr.push(`<w:tabs><w:tab w:val="right" w:pos="${opts.rightTabPos}"/></w:tabs>`);
  }

  const spacingAttrs: string[] = [];
  if (opts.spaceBefore !== undefined) spacingAttrs.push(`w:before="${opts.spaceBefore}"`);
  if (opts.spaceAfter !== undefined) spacingAttrs.push(`w:after="${opts.spaceAfter}"`);
  if (opts.lineSpacing !== undefined) {
    spacingAttrs.push(`w:line="${opts.lineSpacing}" w:lineRule="auto"`);
  }
  if (spacingAttrs.length > 0) {
    pPr.push(`<w:spacing ${spacingAttrs.join(' ')}/>`);
  }

  const indAttrs: string[] = [];
  if (opts.leftIndent !== undefined) indAttrs.push(`w:left="${opts.leftIndent}"`);
  if (opts.firstLineIndent !== undefined && opts.firstLineIndent > 0) {
    indAttrs.push(`w:firstLine="${opts.firstLineIndent}"`);
  }
  if (opts.hangingIndent !== undefined && opts.hangingIndent > 0) {
    indAttrs.push(`w:hanging="${opts.hangingIndent}"`);
  }
  if (indAttrs.length > 0) {
    pPr.push(`<w:ind ${indAttrs.join(' ')}/>`);
  }

  if (opts.align) {
    pPr.push(`<w:jc w:val="${opts.align}"/>`);
  }

  const pPrXml = pPr.length > 0 ? `<w:pPr>${pPr.join('')}</w:pPr>` : '';
  return `<w:p>${pPrXml}${runsXml}</w:p>`;
}

function defaultBodyParagraphOpts(meta: DocMeta): ParagraphOpts {
  switch (meta.mode) {
    case 'letter':
      return { align: 'both', spaceBefore: 0, spaceAfter: 160, lineSpacing: 240 };
    case 'compact':
      return { align: 'both', spaceBefore: 0, spaceAfter: 80, lineSpacing: 268 };
    case 'formal':
      return { align: 'both', spaceBefore: 0, spaceAfter: 0, lineSpacing: 480, firstLineIndent: 567 };
    case 'report':
    default:
      return { align: 'both', spaceBefore: 0, spaceAfter: 120, lineSpacing: 288 };
  }
}

/**
 * Detects a standalone LaTeX horizontal rule paragraph such as:
 *   \noindent\textcolor{MictoBlue}{\rule{\textwidth}{0.9pt}}
 *   {\color{RuleGray}\rule{0.82\textwidth}{0.7pt}}
 *   \rule{\textwidth}{1pt}
 *   \hrule
 * and converts it into a clean native Word horizontal divider line.
 */
function tryRenderStandaloneRule(trimmed: string): string | null {
  const withoutNoIndent = trimmed
    .replace(/^\\noindent\s*/, '')
    .replace(/\\par\s*$/, '')
    .trim();

  if (withoutNoIndent === '\\hrule' || withoutNoIndent === '\\hrulefill') {
    return makeParagraph('', {
      spaceBefore: 40,
      spaceAfter: 120,
      bottomBorder: { color: COLORS.RuleGray!, sz: 6 }
    });
  }

  // Match \textcolor{Color}{\rule[opt]{width}{thickness}}
  const tcRule = withoutNoIndent.match(
    /^\\textcolor\{([^}]+)\}\s*\{\s*\\rule(?:\[[^\]]*\])?\{[^}]*\}\{([^}]*)\}\s*\}$/
  );
  // Match {\color{Color}\rule[opt]{width}{thickness}}
  const colRule = withoutNoIndent.match(
    /^\{\s*\\color\{([^}]+)\}\s*\\rule(?:\[[^\]]*\])?\{[^}]*\}\{([^}]*)\}\s*\}$/
  );
  // Match bare \rule[opt]{width}{thickness}
  const bareRule = withoutNoIndent.match(
    /^\\rule(?:\[[^\]]*\])?\{[^}]*\}\{([^}]*)\}$/
  );

  let colorName: string | undefined;
  let thicknessStr: string | undefined;

  if (tcRule) {
    colorName = tcRule[1];
    thicknessStr = tcRule[2];
  } else if (colRule) {
    colorName = colRule[1];
    thicknessStr = colRule[2];
  } else if (bareRule) {
    thicknessStr = bareRule[1];
  } else {
    return null;
  }

  const color = resolveColor(colorName) ?? COLORS.RuleGray!;
  const ptMatch = thicknessStr?.match(/([\d.]+)\s*pt/i);
  const mmMatch = thicknessStr?.match(/([\d.]+)\s*mm/i);
  let ptVal = 0.8;
  if (ptMatch?.[1]) ptVal = Number(ptMatch[1]);
  else if (mmMatch?.[1]) ptVal = Number(mmMatch[1]) * 2.835;
  // OOXML border sz is in 1/8 pt increments (min 4 = 0.5pt, max 24 = 3pt)
  const sz = Math.max(4, Math.min(24, Math.round(ptVal * 8)));

  return makeParagraph('', {
    spaceBefore: 40,
    spaceAfter: 120,
    bottomBorder: { color, sz }
  });
}

function renderPlainParagraph(
  tex: string,
  ctx: BuildContext,
  overrideOpts: ParagraphOpts = {},
  baseStyle: InlineStyle = {}
): string {
  const trimmed = tex.trim();
  if (!trimmed) return '';

  const ruleXml = tryRenderStandaloneRule(trimmed);
  if (ruleXml) return ruleXml;

  const hasNoIndent = /^\\noindent\b/.test(trimmed);
  const hasCentering = /\\centering\b/.test(trimmed);
  const hasRaggedRight = /\\raggedright\b/.test(trimmed);
  const hasRaggedLeft = /\\raggedleft\b/.test(trimmed);

  const baseHalfPt = ctx.meta.fontSizePt * 2;
  const { xml, hasRightTab } = renderInlineRuns(trimmed, baseStyle, baseHalfPt);
  if (!xml) return '';

  const opts: ParagraphOpts = {
    ...defaultBodyParagraphOpts(ctx.meta),
    ...overrideOpts
  };
  if (hasNoIndent) {
    opts.firstLineIndent = 0;
  }
  if (hasRightTab) {
    opts.rightTabPos = ctx.contentWidthTwips;
    if (!overrideOpts.align) opts.align = 'left';
  }
  if (!overrideOpts.align) {
    if (hasCentering) opts.align = 'center';
    else if (hasRaggedLeft) opts.align = 'right';
    else if (hasRaggedRight) opts.align = 'left';
  }
  return makeParagraph(xml, opts);
}

interface ParsedCol {
  align: 'left' | 'center' | 'right';
  widthRatio: number | null; // null = flexible X/L column
}

function parseColumnSpec(spec: string, contentWidthTwips: number): {
  cols: ParsedCol[];
  widths: number[];
  hasBorders: boolean;
} {
  const hasBorders = spec.includes('|');
  const cols: ParsedCol[] = [];
  let i = 0;
  while (i < spec.length) {
    const ch = spec[i]!;
    if (ch === '|' || ch === ' ' || ch === '\t') {
      i++;
      continue;
    }
    if (ch === '@' || ch === '>' || ch === '<') {
      const grp = readBraceArg(spec, i + 1);
      i = grp ? grp.nextPos : i + 1;
      continue;
    }
    if (ch === 'L' || ch === 'X' || ch === 'l') {
      cols.push({ align: 'left', widthRatio: null });
      i++;
      continue;
    }
    if (ch === 'c') {
      cols.push({ align: 'center', widthRatio: null });
      i++;
      continue;
    }
    if (ch === 'r') {
      cols.push({ align: 'right', widthRatio: null });
      i++;
      continue;
    }
    if (ch === 'P' || ch === 'R' || ch === 'C' || ch === 'p' || ch === 'm' || ch === 'b') {
      const arg = readBraceArg(spec, i + 1);
      let ratio: number | null = null;
      if (arg) {
        const tw = arg.value.match(/([\d.]+)\s*\\(?:textwidth|linewidth)/);
        const cm = arg.value.match(/([\d.]+)\s*cm/);
        const mm = arg.value.match(/([\d.]+)\s*mm/);
        const inch = arg.value.match(/([\d.]+)\s*in/);
        if (tw?.[1]) {
          ratio = Number(tw[1]);
        } else if (cm?.[1]) {
          ratio = (Number(cm[1]) * 566.93) / contentWidthTwips;
        } else if (mm?.[1]) {
          ratio = (Number(mm[1]) * 56.693) / contentWidthTwips;
        } else if (inch?.[1]) {
          ratio = (Number(inch[1]) * 1440) / contentWidthTwips;
        }
        i = arg.nextPos;
      } else {
        i++;
      }
      const align = ch === 'R' ? 'right' : ch === 'C' ? 'center' : 'left';
      cols.push({ align, widthRatio: ratio });
      continue;
    }
    i++;
  }

  if (cols.length === 0) {
    cols.push({ align: 'left', widthRatio: 1 });
  }

  const fixedSum = cols.reduce((s, c) => s + (c.widthRatio ?? 0), 0);
  const flexCount = cols.filter((c) => c.widthRatio === null).length;
  const remaining = Math.max(0.15, 1 - fixedSum);
  const flexRatio = flexCount > 0 ? remaining / flexCount : 0;

  const rawRatios = cols.map((c) => c.widthRatio ?? flexRatio);
  const totalRatio = rawRatios.reduce((s, r) => s + r, 0) || 1;
  const widths = rawRatios.map((r) => Math.max(600, Math.round((r / totalRatio) * contentWidthTwips)));

  return { cols, widths, hasBorders };
}

function splitLatexRows(body: string): string[] {
  const rows: string[] = [];
  let cur = '';
  let depth = 0;
  let i = 0;

  while (i < body.length) {
    const ch = body[i]!;
    if (ch === '\\' && body[i + 1] === '\\' && depth === 0) {
      rows.push(cur);
      cur = '';
      i += 2;
      const opt = readOptArg(body, i);
      if (opt) i = opt.nextPos;
      continue;
    }
    if (ch === '\\' && i + 1 < body.length) {
      cur += body.slice(i, i + 2);
      i += 2;
      continue;
    }
    if (ch === '{') depth++;
    else if (ch === '}') depth = Math.max(0, depth - 1);
    cur += ch;
    i++;
  }
  if (cur.trim()) rows.push(cur);
  return rows;
}

function splitLatexCells(row: string): string[] {
  const cells: string[] = [];
  let cur = '';
  let depth = 0;
  let i = 0;
  while (i < row.length) {
    const ch = row[i]!;
    if (ch === '\\' && i + 1 < row.length) {
      cur += row.slice(i, i + 2);
      i += 2;
      continue;
    }
    if (ch === '{') depth++;
    else if (ch === '}') depth = Math.max(0, depth - 1);
    if (ch === '&' && depth === 0) {
      cells.push(cur);
      cur = '';
      i++;
      continue;
    }
    cur += ch;
    i++;
  }
  cells.push(cur);
  return cells;
}

function renderLatexTable(
  colSpec: string,
  tableBody: string,
  ctx: BuildContext,
  fontSizeHalfPt: number,
  overrideBorders?: boolean
): string {
  const { cols, widths, hasBorders: specBorders } = parseColumnSpec(colSpec, ctx.contentWidthTwips);
  const hasBorders = overrideBorders ?? specBorders;
  const rows = splitLatexRows(tableBody);

  const tblBorders = hasBorders
    ? `<w:tblBorders>
        <w:top w:val="single" w:sz="4" w:space="0" w:color="${COLORS.RuleGray}"/>
        <w:left w:val="single" w:sz="4" w:space="0" w:color="${COLORS.RuleGray}"/>
        <w:bottom w:val="single" w:sz="4" w:space="0" w:color="${COLORS.RuleGray}"/>
        <w:right w:val="single" w:sz="4" w:space="0" w:color="${COLORS.RuleGray}"/>
        <w:insideH w:val="single" w:sz="4" w:space="0" w:color="${COLORS.RuleGray}"/>
        <w:insideV w:val="single" w:sz="4" w:space="0" w:color="${COLORS.RuleGray}"/>
      </w:tblBorders>`
    : `<w:tblBorders>
        <w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        <w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        <w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        <w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        <w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        <w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/>
      </w:tblBorders>`;

  const gridCols = widths.map((w) => `<w:gridCol w:w="${w}"/>`).join('');
  const xmlRows: string[] = [];

  for (const rawRow of rows) {
    // Strip horizontal rules
    let cleaned = rawRow
      .replace(/\\hline\b/g, '')
      .replace(/\\toprule\b/g, '')
      .replace(/\\midrule\b/g, '')
      .replace(/\\bottomrule\b/g, '')
      .replace(/\\cline\{[^}]*\}/g, '')
      .replace(/\\endhead\b/g, '')
      .replace(/\\endfirsthead\b/g, '')
      .trim();

    if (!cleaned) continue;

    let rowFill: string | undefined;
    let isHeaderRow = false;

    if (/\\headrowgray\b/.test(cleaned)) {
      rowFill = 'E5E7EB';
      isHeaderRow = true;
      cleaned = cleaned.replace(/\\headrowgray\b/g, '').trim();
    } else if (/\\headrow\b/.test(cleaned)) {
      rowFill = COLORS.MictoTint;
      isHeaderRow = true;
      cleaned = cleaned.replace(/\\headrow\b/g, '').trim();
    } else {
      const rc = cleaned.match(/\\rowcolor\{([^}]+)\}/);
      if (rc?.[1]) {
        rowFill = resolveColor(rc[1]);
        cleaned = cleaned.replace(/\\rowcolor\{[^}]+\}/g, '').trim();
      }
    }

    const rawCells = splitLatexCells(cleaned);
    let colIdx = 0;
    const xmlCells: string[] = [];

    for (const rawCell of rawCells) {
      let cellText = rawCell.trim();
      let span = 1;
      let cellAlign: 'left' | 'center' | 'right' = cols[colIdx]?.align ?? 'left';

      // Support \multicolumn{N}{align}{content}
      if (cellText.startsWith('\\multicolumn')) {
        const p1 = readBraceArg(cellText, '\\multicolumn'.length);
        const p2 = p1 ? readBraceArg(cellText, p1.nextPos) : null;
        const p3 = p2 ? readBraceArg(cellText, p2.nextPos) : null;
        if (p1 && p2 && p3) {
          span = Math.max(1, Number(p1.value.trim()) || 1);
          if (p2.value.includes('c') || p2.value.includes('C')) cellAlign = 'center';
          else if (p2.value.includes('r') || p2.value.includes('R')) cellAlign = 'right';
          else cellAlign = 'left';
          cellText = p3.value.trim();
        }
      }

      let cellFill = rowFill;
      const cellColorMatch = cellText.match(/\\cellcolor\{([^}]+)\}/);
      if (cellColorMatch?.[1]) {
        cellFill = resolveColor(cellColorMatch[1]);
        cellText = cellText.replace(/\\cellcolor\{[^}]+\}/g, '').trim();
      }

      let cellWidth = 0;
      for (let s = 0; s < span; s++) {
        cellWidth += widths[Math.min(colIdx + s, widths.length - 1)] ?? 1500;
      }

      const tcPr: string[] = [`<w:tcW w:w="${cellWidth}" w:type="dxa"/>`];
      if (span > 1) tcPr.push(`<w:gridSpan w:val="${span}"/>`);
      if (cellFill) tcPr.push(`<w:shd w:val="clear" w:color="auto" w:fill="${cellFill}"/>`);
      tcPr.push('<w:vAlign w:val="top"/>');

      const { xml: runsXml } = renderInlineRuns(cellText, {}, fontSizeHalfPt);
      const cellPara = makeParagraph(runsXml, {
        align: cellAlign,
        spaceBefore: 0,
        spaceAfter: 0,
        lineSpacing: 252
      });

      xmlCells.push(`<w:tc><w:tcPr>${tcPr.join('')}</w:tcPr>${cellPara}</w:tc>`);
      colIdx += span;
    }

    // Pad missing trailing cells if a row had fewer columns than grid
    while (colIdx < cols.length) {
      const w = widths[colIdx] ?? 1500;
      const fillXml = rowFill ? `<w:shd w:val="clear" w:color="auto" w:fill="${rowFill}"/>` : '';
      xmlCells.push(
        `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${fillXml}</w:tcPr><w:p/></w:tc>`
      );
      colIdx++;
    }

    const trPr = `<w:trPr><w:cantSplit/>${isHeaderRow ? '<w:tblHeader/>' : ''}</w:trPr>`;
    xmlRows.push(`<w:tr>${trPr}${xmlCells.join('')}</w:tr>`);
  }

  if (xmlRows.length === 0) {
    return '';
  }

  const cellMarLeft = hasBorders ? 110 : 0;
  const cellMarRight = hasBorders ? 110 : 80;
  const cellMarTB = hasBorders ? 80 : 50;

  // Strict ECMA-376 CT_TblPr sequence: tblW -> tblBorders -> tblLayout -> tblCellMar
  return `<w:tbl>
    <w:tblPr>
      <w:tblW w:w="${ctx.contentWidthTwips}" w:type="dxa"/>
      ${tblBorders}
      <w:tblLayout w:type="fixed"/>
      <w:tblCellMar>
        <w:top w:w="${cellMarTB}" w:type="dxa"/>
        <w:left w:w="${cellMarLeft}" w:type="dxa"/>
        <w:bottom w:w="${cellMarTB}" w:type="dxa"/>
        <w:right w:w="${cellMarRight}" w:type="dxa"/>
      </w:tblCellMar>
    </w:tblPr>
    <w:tblGrid>${gridCols}</w:tblGrid>
    ${xmlRows.join('\n')}
  </w:tbl>`;
}

function renderCalloutBox(
  kind: 'info' | 'warn' | 'alert',
  title: string,
  bodyTex: string,
  ctx: BuildContext
): string {
  const palette =
    kind === 'alert'
      ? { bg: COLORS.AlertRedBg!, border: COLORS.AlertRed!, titleBg: COLORS.AlertRedBg!, titleColor: COLORS.AlertRed! }
      : kind === 'warn'
        ? { bg: COLORS.WarnAmberBg!, border: COLORS.WarnAmber!, titleBg: COLORS.WarnAmberBg!, titleColor: COLORS.WarnAmber! }
        : { bg: COLORS.MictoTint!, border: COLORS.MictoBlue!, titleBg: COLORS.MictoBlue!, titleColor: 'FFFFFF' };

  const smallHalfPt = Math.max(19, ctx.meta.fontSizePt * 2 - 2);
  const { xml: titleRuns } = renderInlineRuns(title, { bold: true, color: palette.titleColor }, smallHalfPt);
  const titlePara = makeParagraph(titleRuns, { spaceBefore: 0, spaceAfter: 0, lineSpacing: 240 });

  const bodyParas = bodyTex
    .split(/\n\s*\n/)
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((chunk) => {
      const { xml } = renderInlineRuns(chunk, {}, smallHalfPt);
      return makeParagraph(xml, { align: 'both', spaceBefore: 0, spaceAfter: 60, lineSpacing: 260 });
    })
    .join('\n');

  return `<w:tbl>
    <w:tblPr>
      <w:tblW w:w="${ctx.contentWidthTwips}" w:type="dxa"/>
      <w:tblBorders>
        <w:top w:val="single" w:sz="6" w:space="0" w:color="${palette.border}"/>
        <w:left w:val="single" w:sz="18" w:space="0" w:color="${palette.border}"/>
        <w:bottom w:val="single" w:sz="6" w:space="0" w:color="${palette.border}"/>
        <w:right w:val="single" w:sz="6" w:space="0" w:color="${palette.border}"/>
        <w:insideH w:val="single" w:sz="4" w:space="0" w:color="${palette.border}"/>
        <w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/>
      </w:tblBorders>
      <w:tblLayout w:type="fixed"/>
      <w:tblCellMar>
        <w:top w:w="90" w:type="dxa"/>
        <w:left w:w="140" w:type="dxa"/>
        <w:bottom w:w="90" w:type="dxa"/>
        <w:right w:w="140" w:type="dxa"/>
      </w:tblCellMar>
    </w:tblPr>
    <w:tblGrid><w:gridCol w:w="${ctx.contentWidthTwips}"/></w:tblGrid>
    <w:tr>
      <w:trPr><w:cantSplit/></w:trPr>
      <w:tc>
        <w:tcPr>
          <w:tcW w:w="${ctx.contentWidthTwips}" w:type="dxa"/>
          <w:shd w:val="clear" w:color="auto" w:fill="${palette.titleBg}"/>
        </w:tcPr>
        ${titlePara}
      </w:tc>
    </w:tr>
    <w:tr>
      <w:trPr><w:cantSplit/></w:trPr>
      <w:tc>
        <w:tcPr>
          <w:tcW w:w="${ctx.contentWidthTwips}" w:type="dxa"/>
          <w:shd w:val="clear" w:color="auto" w:fill="${palette.bg}"/>
        </w:tcPr>
        ${bodyParas || '<w:p/>'}
      </w:tc>
    </w:tr>
  </w:tbl>
  ${makeParagraph('', { spaceBefore: 0, spaceAfter: 80 })}`;
}

function renderCodeListing(caption: string | undefined, code: string, ctx: BuildContext): string {
  const blocks: string[] = [];
  const baseHalfPt = ctx.meta.fontSizePt * 2;

  if (caption) {
    ctx.listingCount++;
    const labelRun = makeTextRun(`Listing ${ctx.listingCount}`, { bold: true }, baseHalfPt);
    const { xml: capRuns } = renderInlineRuns(caption, { italic: true }, baseHalfPt);
    blocks.push(
      makeParagraph(labelRun, { spaceBefore: 120, spaceAfter: 20, keepNext: true }),
      makeParagraph(capRuns, { spaceBefore: 0, spaceAfter: 80, keepNext: true })
    );
  }

  const trimmedCode = code.replace(/^\r?\n/, '').replace(/\r?\n$/, '');
  const codeLines = trimmedCode.split(/\r?\n/);
  const codeHalfPt = 18; // 9pt monospace
  const codeParas = codeLines
    .map((line) => {
      const run = makeTextRun(line.length > 0 ? line : ' ', { mono: true }, codeHalfPt);
      return makeParagraph(run, { spaceBefore: 0, spaceAfter: 0, lineSpacing: 220 });
    })
    .join('\n');

  blocks.push(`<w:tbl>
    <w:tblPr>
      <w:tblW w:w="${ctx.contentWidthTwips}" w:type="dxa"/>
      <w:tblBorders>
        <w:top w:val="single" w:sz="4" w:space="0" w:color="${COLORS.RuleGray}"/>
        <w:left w:val="single" w:sz="4" w:space="0" w:color="${COLORS.RuleGray}"/>
        <w:bottom w:val="single" w:sz="4" w:space="0" w:color="${COLORS.RuleGray}"/>
        <w:right w:val="single" w:sz="4" w:space="0" w:color="${COLORS.RuleGray}"/>
      </w:tblBorders>
      <w:tblLayout w:type="fixed"/>
      <w:tblCellMar>
        <w:top w:w="100" w:type="dxa"/>
        <w:left w:w="140" w:type="dxa"/>
        <w:bottom w:w="100" w:type="dxa"/>
        <w:right w:w="140" w:type="dxa"/>
      </w:tblCellMar>
    </w:tblPr>
    <w:tblGrid><w:gridCol w:w="${ctx.contentWidthTwips}"/></w:tblGrid>
    <w:tr>
      <w:tc>
        <w:tcPr>
          <w:tcW w:w="${ctx.contentWidthTwips}" w:type="dxa"/>
          <w:shd w:val="clear" w:color="auto" w:fill="${COLORS.CodeBg}"/>
        </w:tcPr>
        ${codeParas}
      </w:tc>
    </w:tr>
  </w:tbl>
  ${makeParagraph('', { spaceBefore: 0, spaceAfter: 80 })}`);

  return blocks.join('\n');
}

function renderSignatoryCell(
  label: string,
  name: string,
  title: string,
  office: string,
  widthTwips: number,
  ctx: BuildContext
): string {
  const baseHalfPt = ctx.meta.fontSizePt * 2;
  const smallHalfPt = Math.max(19, baseHalfPt - 2);
  const paras: string[] = [];

  if (label.trim()) {
    const { xml } = renderInlineRuns(label, {}, baseHalfPt);
    paras.push(makeParagraph(xml, { spaceBefore: 0, spaceAfter: 440, lineSpacing: 240, keepNext: true }));
  } else {
    paras.push(makeParagraph('', { spaceBefore: 0, spaceAfter: 240, keepNext: true }));
  }

  const { xml: nameXml } = renderInlineRuns(name, { bold: true }, baseHalfPt);
  paras.push(makeParagraph(nameXml, { spaceBefore: 0, spaceAfter: 20, lineSpacing: 240, keepNext: true }));

  if (title.trim()) {
    const { xml: titleXml } = renderInlineRuns(title, {}, smallHalfPt);
    paras.push(makeParagraph(titleXml, { spaceBefore: 0, spaceAfter: 20, lineSpacing: 240, keepNext: true }));
  }

  if (office.trim()) {
    const { xml: officeXml } = renderInlineRuns(office, { color: COLORS.TextMuted }, smallHalfPt);
    paras.push(makeParagraph(officeXml, { spaceBefore: 0, spaceAfter: 0, lineSpacing: 240 }));
  }

  return `<w:tc><w:tcPr><w:tcW w:w="${widthTwips}" w:type="dxa"/></w:tcPr>${paras.join('')}</w:tc>`;
}

function renderBorderlessTable(gridWidths: number[], cellsXml: string, totalWidth: number): string {
  const grid = gridWidths.map((w) => `<w:gridCol w:w="${w}"/>`).join('');
  return `<w:tbl>
    <w:tblPr>
      <w:tblW w:w="${totalWidth}" w:type="dxa"/>
      <w:tblBorders>
        <w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        <w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        <w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        <w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        <w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        <w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/>
      </w:tblBorders>
      <w:tblLayout w:type="fixed"/>
      <w:tblCellMar>
        <w:top w:w="0" w:type="dxa"/>
        <w:left w:w="0" w:type="dxa"/>
        <w:bottom w:w="0" w:type="dxa"/>
        <w:right w:w="0" w:type="dxa"/>
      </w:tblCellMar>
    </w:tblPr>
    <w:tblGrid>${grid}</w:tblGrid>
    <w:tr><w:trPr><w:cantSplit/></w:trPr>${cellsXml}</w:tr>
  </w:tbl>
  ${makeParagraph('', { spaceBefore: 0, spaceAfter: 120 })}`;
}

function makeInlineImageParagraph(
  relId: string,
  drawingId: number,
  fileName: string,
  widthEmu: number,
  heightEmu: number
): string {
  const run = `<w:r>
    <w:drawing>
      <wp:inline distT="0" distB="0" distL="0" distR="0">
        <wp:extent cx="${widthEmu}" cy="${heightEmu}"/>
        <wp:effectExtent l="0" t="0" r="0" b="0"/>
        <wp:docPr id="${drawingId}" name="${escapeXml(fileName)}"/>
        <wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>
        <a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
          <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
            <pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
              <pic:nvPicPr>
                <pic:cNvPr id="${drawingId}" name="${escapeXml(fileName)}"/>
                <pic:cNvPicPr/>
              </pic:nvPicPr>
              <pic:blipFill>
                <a:blip r:embed="${relId}"/>
                <a:stretch><a:fillRect/></a:stretch>
              </pic:blipFill>
              <pic:spPr>
                <a:xfrm><a:off x="0" y="0"/><a:ext cx="${widthEmu}" cy="${heightEmu}"/></a:xfrm>
                <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
              </pic:spPr>
            </pic:pic>
          </a:graphicData>
        </a:graphic>
      </wp:inline>
    </w:drawing>
  </w:r>`;
  return makeParagraph(run, { align: 'center', spaceBefore: 60, spaceAfter: 120 });
}

function spawnSimple(
  command: string,
  args: string[],
  cwd: string,
  env?: NodeJS.ProcessEnv
): Promise<number> {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd,
      env,
      stdio: 'ignore',
      windowsHide: true
    });
    child.on('error', () => resolve(1));
    child.on('close', (code) => resolve(code ?? 1));
  });
}

/**
 * Compiles an embedded TikZ snippet into a crisp 300-DPI PNG so diagrams inside
 * editable Word documents render cleanly as inline figures while all prose stays editable.
 */
async function renderTikzSnippetToPng(
  tikzBlock: string,
  ctx: BuildContext
): Promise<Buffer | null> {
  const tempDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'micto-tikz-'));
  try {
    const texSource = `\\documentclass[border=4pt]{standalone}
\\usepackage[T1]{fontenc}
\\usepackage[utf8]{inputenc}
\\usepackage[scaled=0.95]{helvet}
\\renewcommand{\\familydefault}{\\sfdefault}
\\usepackage{xcolor}
\\usepackage{tikz}
\\usetikzlibrary{positioning, shapes.geometric, arrows.meta, fit, backgrounds, calc}
\\definecolor{MictoBlue}{HTML}{3C54A5}
\\definecolor{MictoBlueDark}{HTML}{273975}
\\definecolor{MictoTint}{HTML}{EEF2FA}
\\definecolor{RuleGray}{HTML}{94A3B8}
\\definecolor{TextMuted}{HTML}{475569}
\\definecolor{AlertRed}{HTML}{991B1B}
\\definecolor{AlertRedBg}{HTML}{FEF2F2}
\\definecolor{WarnAmber}{HTML}{92400E}
\\definecolor{WarnAmberBg}{HTML}{FFFBEB}
\\definecolor{ZoneGray}{HTML}{F8FAFC}
\\definecolor{OkGreen}{HTML}{166534}
\\definecolor{OkGreenBg}{HTML}{F0FDF4}
\\begin{document}
${tikzBlock}
\\end{document}
`;
    const texFile = path.join(tempDir, 'diagram.tex');
    await fsp.writeFile(texFile, texSource, 'utf8');

    const latexCode = await spawnSimple(
      'pdflatex',
      ['-interaction=nonstopmode', '-halt-on-error', 'diagram.tex'],
      tempDir
    );
    if (latexCode !== 0) return null;

    const pdfPath = path.join(tempDir, 'diagram.pdf');
    if (!fs.existsSync(pdfPath)) return null;

    const ppmCode = await spawnSimple(
      'pdftoppm',
      ['-png', '-r', '300', '-singlefile', pdfPath, path.join(tempDir, 'diagram')],
      tempDir
    );
    const pngPath = path.join(tempDir, 'diagram.png');
    if (ppmCode !== 0 || !fs.existsSync(pngPath)) return null;

    return await fsp.readFile(pngPath);
  } catch {
    return null;
  } finally {
    await fsp.rm(tempDir, { recursive: true, force: true });
  }
}

function renderListItems(
  body: string,
  numId: number,
  level: number,
  ctx: BuildContext
): string {
  const blocks: string[] = [];
  const baseHalfPt = ctx.meta.fontSizePt * 2;
  let i = 0;

  // Split top-level \item segments while respecting nested lists
  const items: string[] = [];
  let current = '';
  let inItem = false;
  let nestDepth = 0;

  while (i < body.length) {
    if (body.startsWith('\\begin{itemize}', i) || body.startsWith('\\begin{enumerate}', i)) {
      const len = body.startsWith('\\begin{itemize}', i) ? '\\begin{itemize}'.length : '\\begin{enumerate}'.length;
      nestDepth++;
      if (inItem) current += body.slice(i, i + len);
      i += len;
      continue;
    }
    if (body.startsWith('\\end{itemize}', i) || body.startsWith('\\end{enumerate}', i)) {
      const len = body.startsWith('\\end{itemize}', i) ? '\\end{itemize}'.length : '\\end{enumerate}'.length;
      nestDepth = Math.max(0, nestDepth - 1);
      if (inItem) current += body.slice(i, i + len);
      i += len;
      continue;
    }
    if (nestDepth === 0 && body.startsWith('\\item', i) && !/[a-zA-Z]/.test(body[i + 5] ?? '')) {
      if (inItem) items.push(current.trim());
      inItem = true;
      current = '';
      i += 5;
      const opt = readOptArg(body, i);
      if (opt) {
        current += `\\textbf{${opt.value}} `;
        i = opt.nextPos;
      }
      continue;
    }
    if (inItem) current += body[i];
    i++;
  }
  if (inItem && current.trim()) items.push(current.trim());

  for (const item of items) {
    // Check if item has a nested list
    const nestedMatch = item.match(/\\begin\{(itemize|enumerate)\}/);
    if (nestedMatch && nestedMatch.index !== undefined) {
      const envName = nestedMatch[1]!;
      const before = item.slice(0, nestedMatch.index).trim();
      const afterBegin = nestedMatch.index + nestedMatch[0].length;
      const nestedEnv = readEnvironmentBody(item, afterBegin, envName);
      if (before) {
        const { xml } = renderInlineRuns(before, {}, baseHalfPt);
        blocks.push(
          makeParagraph(xml, {
            styleId: 'ListParagraph',
            align: 'both',
            numId,
            ilvl: level,
            spaceBefore: 0,
            spaceAfter: 50,
            lineSpacing: ctx.meta.mode === 'formal' ? 480 : 276
          })
        );
      }
      if (nestedEnv) {
        blocks.push(
          renderListItems(nestedEnv.body, envName === 'itemize' ? 1 : 2, Math.min(2, level + 1), ctx)
        );
      }
    } else {
      const { xml } = renderInlineRuns(item, {}, baseHalfPt);
      blocks.push(
        makeParagraph(xml, {
          styleId: 'ListParagraph',
          align: 'both',
          numId,
          ilvl: level,
          spaceBefore: 0,
          spaceAfter: 50,
          lineSpacing: ctx.meta.mode === 'formal' ? 480 : 276
        })
      );
    }
  }

  return blocks.join('\n');
}

async function parseBodyToWordXml(bodyTex: string, ctx: BuildContext): Promise<string> {
  const blocks: string[] = [];
  const baseHalfPt = ctx.meta.fontSizePt * 2;
  let textBuffer = '';

  const flushParagraphs = (): void => {
    const raw = textBuffer;
    textBuffer = '';
    if (!raw.trim()) return;
    const chunks = raw.split(/\n\s*\n/);
    for (const chunk of chunks) {
      const pXml = renderPlainParagraph(chunk, ctx);
      if (pXml) blocks.push(pXml);
    }
  };

  let i = 0;
  while (i < bodyTex.length) {
    // Look for block-level LaTeX commands/environments
    if (bodyTex[i] !== '\\') {
      textBuffer += bodyTex[i];
      i++;
      continue;
    }

    // \begin{...}
    if (bodyTex.startsWith('\\begin{', i)) {
      const envArg = readBraceArg(bodyTex, i + '\\begin'.length);
      if (envArg) {
        const envName = envArg.value.trim();
        const env = readEnvironmentBody(bodyTex, envArg.nextPos, envName);
        if (env) {
          flushParagraphs();
          i = env.nextPos;

          if (envName === 'itemize' || envName === 'enumerate') {
            // Skip optional enumitem [...] arg right after \begin{itemize}
            let inner = env.body;
            const opt = readOptArg(inner, 0);
            if (opt) inner = inner.slice(opt.nextPos);
            blocks.push(renderListItems(inner, envName === 'itemize' ? 1 : 2, 0, ctx));
            continue;
          }

          if (
            envName === 'mictoinfo' ||
            envName === 'techNote' ||
            envName === 'mictowarn' ||
            envName === 'techWarn' ||
            envName === 'mictoalert' ||
            envName === 'techAlert'
          ) {
            const titleArg = readBraceArg(env.body, 0);
            const title = titleArg ? titleArg.value : '';
            const content = titleArg ? env.body.slice(titleArg.nextPos) : env.body;
            const kind =
              envName === 'mictoalert' || envName === 'techAlert'
                ? 'alert'
                : envName === 'mictowarn' || envName === 'techWarn'
                  ? 'warn'
                  : 'info';
            blocks.push(renderCalloutBox(kind, title, content, ctx));
            continue;
          }

          if (envName === 'mictometa') {
            ctx.tableCount++;
            const metaSpec = '|P{0.18\\textwidth}|L|P{0.16\\textwidth}|P{0.24\\textwidth}|';
            blocks.push(renderLatexTable(metaSpec, env.body, ctx, Math.max(19, baseHalfPt - 2), true));
            blocks.push(makeParagraph('', { spaceBefore: 0, spaceAfter: 80 }));
            continue;
          }

          if (envName === 'table' || envName === 'table*') {
            let inner = env.body;
            const posOpt = readOptArg(inner, 0);
            if (posOpt) inner = inner.slice(posOpt.nextPos);

            // Extract \caption{...}
            const capIdx = inner.indexOf('\\caption');
            if (capIdx !== -1) {
              const capArg = readBraceArg(inner, capIdx + '\\caption'.length);
              if (capArg) {
                ctx.tableCount++;
                const labelRun = makeTextRun(`Table ${ctx.tableCount}`, { bold: true }, baseHalfPt);
                const { xml: capRuns } = renderInlineRuns(capArg.value, { italic: true }, baseHalfPt);
                blocks.push(
                  makeParagraph(labelRun, { spaceBefore: 120, spaceAfter: 20, keepNext: true }),
                  makeParagraph(capRuns, { spaceBefore: 0, spaceAfter: 80, keepNext: true })
                );
              }
            }

            // Locate tabularx / tabular / longtable inside table
            const tabMatch = inner.match(/\\begin\{(tabularx|tabular|longtable)\}/);
            if (tabMatch && tabMatch.index !== undefined) {
              const tabEnvName = tabMatch[1]!;
              const tabBody = readEnvironmentBody(
                inner,
                tabMatch.index + tabMatch[0].length,
                tabEnvName
              );
              if (tabBody) {
                let ptr = 0;
                if (tabEnvName === 'tabularx') {
                  const wArg = readBraceArg(tabBody.body, ptr);
                  if (wArg) ptr = wArg.nextPos;
                }
                const specArg = readBraceArg(tabBody.body, ptr);
                if (specArg) {
                  const tblFont = /\\footnotesize\b/.test(inner)
                    ? Math.max(19, baseHalfPt - 2)
                    : Math.max(20, baseHalfPt - 2);
                  blocks.push(
                    renderLatexTable(specArg.value, tabBody.body.slice(specArg.nextPos), ctx, tblFont)
                  );
                  blocks.push(makeParagraph('', { spaceBefore: 0, spaceAfter: 100 }));
                }
              }
            }
            continue;
          }

          if (envName === 'tabularx' || envName === 'tabular' || envName === 'longtable') {
            ctx.tableCount++;
            let ptr = 0;
            if (envName === 'tabularx') {
              const wArg = readBraceArg(env.body, ptr);
              if (wArg) ptr = wArg.nextPos;
            }
            const specArg = readBraceArg(env.body, ptr);
            if (specArg) {
              blocks.push(
                renderLatexTable(
                  specArg.value,
                  env.body.slice(specArg.nextPos),
                  ctx,
                  Math.max(18, baseHalfPt - 2)
                )
              );
              blocks.push(makeParagraph('', { spaceBefore: 0, spaceAfter: 100 }));
            }
            continue;
          }

          if (envName === 'lstlisting') {
            let inner = env.body;
            let caption: string | undefined;
            const opt = readOptArg(inner, 0);
            if (opt) {
              const capMatch = opt.value.match(/caption\s*=\s*(?:\{([^}]*)\}|([^,\]]+))/);
              caption = (capMatch?.[1] ?? capMatch?.[2])?.trim();
              inner = inner.slice(opt.nextPos);
            }
            blocks.push(renderCodeListing(caption, inner, ctx));
            continue;
          }

          if (envName === 'apareferences') {
            const entries = env.body
              .split(/\n\s*\n/)
              .map((s) => s.trim())
              .filter(Boolean);
            for (const entry of entries) {
              const { xml } = renderInlineRuns(entry, {}, baseHalfPt);
              if (xml) {
                blocks.push(
                  makeParagraph(xml, {
                    align: 'both',
                    leftIndent: 720,
                    hangingIndent: 720,
                    spaceBefore: 0,
                    spaceAfter: 120,
                    lineSpacing: 240
                  })
                );
              }
            }
            continue;
          }

          if (envName === 'figure' || envName === 'figure*') {
            let inner = env.body;
            const posOpt = readOptArg(inner, 0);
            if (posOpt) inner = inner.slice(posOpt.nextPos);

            ctx.figureCount++;
            const capIdx = inner.indexOf('\\caption');
            if (capIdx !== -1) {
              const capArg = readBraceArg(inner, capIdx + '\\caption'.length);
              if (capArg) {
                const labelRun = makeTextRun(`Figure ${ctx.figureCount}`, { bold: true }, baseHalfPt);
                const { xml: capRuns } = renderInlineRuns(capArg.value, { italic: true }, baseHalfPt);
                blocks.push(
                  makeParagraph(labelRun, { spaceBefore: 120, spaceAfter: 20, keepNext: true }),
                  makeParagraph(capRuns, { spaceBefore: 0, spaceAfter: 80, keepNext: true })
                );
              }
            }

            let embedded = false;

            // Case A: \includegraphics[...]{path}
            const imgIdx = inner.indexOf('\\includegraphics');
            if (imgIdx !== -1) {
              let p = imgIdx + '\\includegraphics'.length;
              const opt = readOptArg(inner, p);
              if (opt) p = opt.nextPos;
              const pathArg = readBraceArg(inner, p);
              if (pathArg) {
                const rawName = pathArg.value.trim();
                const candidates = [
                  path.resolve(ctx.texDir, rawName),
                  path.resolve(ctx.assetsDir, rawName),
                  path.resolve(ctx.texDir, `${rawName}.png`),
                  path.resolve(ctx.assetsDir, `${rawName}.png`)
                ];
                const found = candidates.find((c) => fs.existsSync(c));
                if (found) {
                  const data = await fsp.readFile(found);
                  const ext = path.extname(found).slice(1).toLowerCase() || 'png';
                  const dims = readImageDimensions(data, ext);
                  const relId = `rIdImg${ctx.media.length + 1}`;
                  const mediaName = `figure-${ctx.figureCount}.${ext}`;
                  ctx.media.push({
                    relId,
                    fileName: mediaName,
                    ext,
                    data,
                    widthPx: dims.width,
                    heightPx: dims.height
                  });
                  const maxW = Math.round(ctx.contentWidthTwips * 635 * 0.92);
                  const h = Math.round((maxW * dims.height) / Math.max(1, dims.width));
                  blocks.push(
                    makeInlineImageParagraph(relId, ctx.nextDrawingId++, mediaName, maxW, h)
                  );
                  embedded = true;
                }
              }
            }

            // Case B: \begin{tikzpicture}...\end{tikzpicture}
            if (!embedded && inner.includes('\\begin{tikzpicture}')) {
              const tkStart = inner.indexOf('\\begin{tikzpicture}');
              const tkEnv = readEnvironmentBody(
                inner,
                tkStart + '\\begin{tikzpicture}'.length,
                'tikzpicture'
              );
              if (tkEnv) {
                const fullTikz = inner.slice(tkStart, tkEnv.nextPos);
                const png = await renderTikzSnippetToPng(fullTikz, ctx);
                if (png) {
                  const dims = readImageDimensions(png, 'png');
                  const relId = `rIdImg${ctx.media.length + 1}`;
                  const mediaName = `diagram-${ctx.figureCount}.png`;
                  ctx.media.push({
                    relId,
                    fileName: mediaName,
                    ext: 'png',
                    data: png,
                    widthPx: dims.width,
                    heightPx: dims.height
                  });
                  const maxW = Math.round(ctx.contentWidthTwips * 635 * 0.94);
                  const h = Math.round((maxW * dims.height) / Math.max(1, dims.width));
                  blocks.push(
                    makeInlineImageParagraph(relId, ctx.nextDrawingId++, mediaName, maxW, h)
                  );
                  embedded = true;
                }
              }
            }

            if (!embedded) {
              blocks.push(
                renderCalloutBox(
                  'info',
                  `Figure ${ctx.figureCount}`,
                  '[Diagram / Figure placeholder — compile with pdflatex or insert diagram image here.]',
                  ctx
                )
              );
            }
            continue;
          }

          if (envName === 'center') {
            const innerChunks = env.body
              .split(/\n\s*\n/)
              .map((s) => s.trim())
              .filter(Boolean);
            for (const chunk of innerChunks) {
              const pXml = renderPlainParagraph(chunk, ctx, { align: 'center', firstLineIndent: 0 });
              if (pXml) blocks.push(pXml);
            }
            continue;
          }

          if (envName === 'singlespace') {
            const innerXml = await parseBodyToWordXml(env.body, ctx);
            blocks.push(innerXml);
            continue;
          }

          if (envName === 'minipage') {
            let ptr = 0;
            const posOpt = readOptArg(env.body, ptr);
            if (posOpt) ptr = posOpt.nextPos;
            const wArg = readBraceArg(env.body, ptr);
            if (wArg) ptr = wArg.nextPos;
            const innerXml = await parseBodyToWordXml(env.body.slice(ptr), ctx);
            blocks.push(innerXml);
            continue;
          }

          if (envName === 'tcolorbox') {
            let inner = env.body;
            let boxTitle = '';
            const opt = readOptArg(inner, 0);
            if (opt) {
              const tm = opt.value.match(/title\s*=\s*(?:\{([^}]*)\}|([^,\]]+))/);
              boxTitle = (tm?.[1] ?? tm?.[2] ?? '').trim();
              inner = inner.slice(opt.nextPos);
            }
            blocks.push(renderCalloutBox('info', boxTitle || 'Note', inner, ctx));
            continue;
          }

          // Any other environment: render body recursively
          const innerXml = await parseBodyToWordXml(env.body, ctx);
          blocks.push(innerXml);
          continue;
        }
      }
    }

    // Block-level macros
    const cmdMatch = bodyTex.slice(i + 1).match(/^([a-zA-Z@]+)(\*?)/);
    if (!cmdMatch) {
      textBuffer += bodyTex[i];
      i++;
      continue;
    }

    const cmd = cmdMatch[1]!;
    const starred = cmdMatch[2] === '*';
    const afterCmd = i + 1 + cmdMatch[0].length;

    if (cmd === 'thispagestyle') {
      const arg = readBraceArg(bodyTex, afterCmd);
      if (arg) {
        if (arg.value.trim() === 'mictocover') {
          ctx.meta.suppressFirstPageNum = true;
        }
        i = arg.nextPos;
        continue;
      }
    }

    if (cmd === 'mictocover') {
      const args: string[] = [];
      let p = afterCmd;
      for (let a = 0; a < 7; a++) {
        const res = readBraceArg(bodyTex, p);
        if (!res) break;
        args.push(res.value);
        p = res.nextPos;
      }
      if (args.length === 7) {
        flushParagraphs();
        ctx.meta.suppressFirstPageNum = true;
        const [docType, mainTitle, subtitle, preparedBy, submittedTo, dateStr, codeStr] = args;

        const { xml: typeXml } = renderInlineRuns(
          docType!,
          { bold: true, color: COLORS.MictoBlue, uppercase: true },
          Math.max(18, baseHalfPt - 2)
        );
        const { xml: titleXml } = renderInlineRuns(
          mainTitle!,
          { bold: true, color: COLORS.MictoBlueDark },
          36
        );
        const { xml: subXml } = renderInlineRuns(
          subtitle!,
          { color: COLORS.TextMuted },
          24
        );
        const { xml: prepXml } = renderInlineRuns(preparedBy!, {}, baseHalfPt);
        const { xml: submXml } = renderInlineRuns(submittedTo!, {}, baseHalfPt);
        const { xml: dateXml } = renderInlineRuns(`\\textbf{Date:} ${dateStr!}`, {}, baseHalfPt);

        blocks.push(
          makeParagraph(typeXml, {
            align: 'center',
            spaceBefore: 720,
            spaceAfter: 240,
            bottomBorder: { color: COLORS.MictoBlue!, sz: 12 }
          }),
          makeParagraph(titleXml, { align: 'center', spaceBefore: 240, spaceAfter: 160, lineSpacing: 260 }),
          makeParagraph(subXml, {
            align: 'center',
            spaceBefore: 0,
            spaceAfter: 600,
            bottomBorder: { color: COLORS.RuleGray!, sz: 6 }
          }),
          makeParagraph(makeTextRun('Prepared by:', { bold: true }, baseHalfPt), {
            align: 'center',
            spaceBefore: 480,
            spaceAfter: 40
          }),
          makeParagraph(prepXml, { align: 'center', spaceBefore: 0, spaceAfter: 360, lineSpacing: 260 }),
          makeParagraph(makeTextRun('Submitted to:', { bold: true }, baseHalfPt), {
            align: 'center',
            spaceBefore: 120,
            spaceAfter: 40
          }),
          makeParagraph(submXml, { align: 'center', spaceBefore: 0, spaceAfter: 440, lineSpacing: 260 }),
          makeParagraph(dateXml, { align: 'center', spaceBefore: 120, spaceAfter: 80 })
        );

        if (codeStr!.trim()) {
          const { xml: codeXml } = renderInlineRuns(
            `\\textbf{Document Control No.:} ${codeStr!}`,
            { color: COLORS.TextMuted },
            Math.max(18, baseHalfPt - 2)
          );
          blocks.push(makeParagraph(codeXml, { align: 'center', spaceBefore: 0, spaceAfter: 0 }));
        }

        // Page break after cover page
        blocks.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
        i = p;
        continue;
      }
    }

    if (cmd === 'mictotitleblock') {
      const a1 = readBraceArg(bodyTex, afterCmd);
      const a2 = a1 ? readBraceArg(bodyTex, a1.nextPos) : null;
      const a3 = a2 ? readBraceArg(bodyTex, a2.nextPos) : null;
      if (a1 && a2 && a3) {
        flushParagraphs();
        const { xml: catXml } = renderInlineRuns(
          a1.value,
          { bold: true, color: COLORS.MictoBlue, uppercase: true },
          18
        );
        const { xml: titleXml } = renderInlineRuns(
          a2.value,
          { bold: true, color: COLORS.MictoBlueDark },
          30
        );
        blocks.push(
          makeParagraph(catXml, {
            spaceBefore: 0,
            spaceAfter: 60,
            topBorder: { color: COLORS.MictoBlue!, sz: 12 }
          })
        );
        if (a3.value.trim()) {
          const { xml: subXml } = renderInlineRuns(a3.value, { color: COLORS.TextMuted }, baseHalfPt);
          blocks.push(
            makeParagraph(titleXml, { spaceBefore: 0, spaceAfter: 60, lineSpacing: 252 }),
            makeParagraph(subXml, {
              spaceBefore: 0,
              spaceAfter: 160,
              bottomBorder: { color: COLORS.RuleGray!, sz: 6 }
            })
          );
        } else {
          blocks.push(
            makeParagraph(titleXml, {
              spaceBefore: 0,
              spaceAfter: 160,
              bottomBorder: { color: COLORS.RuleGray!, sz: 6 }
            })
          );
        }
        i = a3.nextPos;
        continue;
      }
    }

    if (cmd === 'mictomemoblock') {
      const args: string[] = [];
      let p = afterCmd;
      for (let a = 0; a < 6; a++) {
        const res = readBraceArg(bodyTex, p);
        if (!res) break;
        args.push(res.value);
        p = res.nextPos;
      }
      if (args.length === 6) {
        flushParagraphs();
        const [memoNo, to, thru, from, dateStr, subject] = args;
        blocks.push(
          makeParagraph(
            makeTextRun('MEMORANDUM', { bold: true, color: COLORS.MictoBlueDark }, 26),
            { align: 'center', spaceBefore: 0, spaceAfter: 40 }
          )
        );
        if (memoNo!.trim()) {
          const { xml: noXml } = renderInlineRuns(
            memoNo!,
            { bold: true, color: COLORS.MictoBlue },
            Math.max(18, baseHalfPt - 2)
          );
          blocks.push(makeParagraph(noXml, { align: 'center', spaceBefore: 0, spaceAfter: 140 }));
        }

        const memoRows: string[] = [
          `\\textbf{TO} & : & ${to!} \\\\`
        ];
        if (thru!.trim()) {
          memoRows.push(`\\textbf{THRU} & : & ${thru!} \\\\`);
        }
        memoRows.push(
          `\\textbf{FROM} & : & ${from!} \\\\`,
          `\\textbf{DATE} & : & ${dateStr!} \\\\`,
          `\\textbf{SUBJECT} & : & \\textbf{${subject!}} \\\\`
        );

        blocks.push(
          renderLatexTable('P{2.2cm}P{0.4cm}L', memoRows.join('\n'), ctx, baseHalfPt, false),
          makeParagraph('', {
            spaceBefore: 40,
            spaceAfter: 160,
            bottomBorder: { color: COLORS.MictoBlue!, sz: 10 }
          })
        );
        i = p;
        continue;
      }
    }

    if (cmd === 'printmictocontents' || cmd === 'tableofcontents') {
      flushParagraphs();
      // Populate an immediately editable Table of Contents from document headings
      // (avoids triggering Word's external-fields security warning on open)
      const tocEntries: string[] = [];
      let secN = 0;
      let subN = 0;
      const headingRe = /\\(section|unnumberedsection|subsection|unnumberedsubsection)(\*?)\s*\{([^{}]+)\}/g;
      for (const m of bodyTex.matchAll(headingRe)) {
        const hCmd = m[1]!;
        const isStar = m[2] === '*';
        const rawTitle = m[3]!.trim();
        if (hCmd === 'section' || hCmd === 'unnumberedsection') {
          let label = rawTitle;
          if (hCmd === 'section' && !isStar) {
            secN++;
            subN = 0;
            label = `${toRoman(secN)}.  ${rawTitle}`;
          }
          const { xml } = renderInlineRuns(label, { bold: true }, baseHalfPt);
          tocEntries.push(makeParagraph(xml, { spaceBefore: 60, spaceAfter: 40, lineSpacing: 240 }));
        } else {
          let label = rawTitle;
          if (hCmd === 'subsection' && !isStar) {
            subN++;
            label = `${toAlpha(subN)}.  ${rawTitle}`;
          }
          const { xml } = renderInlineRuns(label, {}, Math.max(19, baseHalfPt - 1));
          tocEntries.push(
            makeParagraph(xml, { leftIndent: 540, spaceBefore: 0, spaceAfter: 30, lineSpacing: 240 })
          );
        }
      }

      blocks.push(
        makeParagraph(
          makeTextRun('TABLE OF CONTENTS', { bold: true, color: COLORS.MictoBlueDark }, baseHalfPt + 2),
          { align: 'center', spaceBefore: 0, spaceAfter: 200, keepNext: true }
        ),
        ...(tocEntries.length > 0
          ? tocEntries
          : [
              makeParagraph(
                makeTextRun('(Sections will appear here)', { italic: true, color: COLORS.TextMuted }, baseHalfPt),
                { spaceBefore: 0, spaceAfter: 120 }
              )
            ]),
        '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'
      );
      i = afterCmd;
      continue;
    }

    if (cmd === 'section' || cmd === 'unnumberedsection') {
      const arg = readBraceArg(bodyTex, afterCmd);
      if (arg) {
        flushParagraphs();
        const isNumbered = cmd === 'section' && !starred;
        let headingText = arg.value.trim();
        if (isNumbered) {
          ctx.sectionCount++;
          ctx.subsectionCount = 0;
          headingText = `${toRoman(ctx.sectionCount)}.  ${headingText}`;
        }
        const isReportOrCompact = ctx.meta.mode === 'report' || ctx.meta.mode === 'compact';
        const { xml } = renderInlineRuns(
          headingText,
          {
            bold: true,
            uppercase: true,
            color: isReportOrCompact ? COLORS.MictoBlueDark : COLORS.black
          },
          baseHalfPt
        );
        blocks.push(
          makeParagraph(xml, {
            styleId: 'Heading1',
            align: isReportOrCompact ? 'left' : 'center',
            spaceBefore: ctx.meta.mode === 'compact' ? 200 : 280,
            spaceAfter: ctx.meta.mode === 'compact' ? 80 : 120,
            keepNext: true,
            pageBreakBefore: ctx.meta.sectionBreaks && ctx.sectionCount > 1
          })
        );
        i = arg.nextPos;
        continue;
      }
    }

    if (cmd === 'subsection' || cmd === 'unnumberedsubsection') {
      const arg = readBraceArg(bodyTex, afterCmd);
      if (arg) {
        flushParagraphs();
        const isNumbered = cmd === 'subsection' && !starred;
        let headingText = arg.value.trim();
        if (isNumbered) {
          ctx.subsectionCount++;
          headingText = `${toAlpha(ctx.subsectionCount)}.  ${headingText}`;
        }
        const { xml } = renderInlineRuns(headingText, { bold: true }, baseHalfPt);
        blocks.push(
          makeParagraph(xml, {
            styleId: 'Heading2',
            spaceBefore: ctx.meta.mode === 'compact' ? 140 : 200,
            spaceAfter: 80,
            keepNext: true
          })
        );
        i = arg.nextPos;
        continue;
      }
    }

    if (cmd === 'subsubsection') {
      const arg = readBraceArg(bodyTex, afterCmd);
      if (arg) {
        flushParagraphs();
        const { xml } = renderInlineRuns(arg.value.trim(), { bold: true, italic: true }, baseHalfPt);
        blocks.push(
          makeParagraph(xml, {
            styleId: 'Heading3',
            spaceBefore: 120,
            spaceAfter: 40,
            keepNext: true
          })
        );
        i = arg.nextPos;
        continue;
      }
    }

    if (cmd === 'mictosignatory') {
      const args: string[] = [];
      let p = afterCmd;
      for (let a = 0; a < 4; a++) {
        const res = readBraceArg(bodyTex, p);
        if (!res) break;
        args.push(res.value);
        p = res.nextPos;
      }
      if (args.length === 4) {
        flushParagraphs();
        const leftW = Math.round(ctx.contentWidthTwips * 0.52);
        const rightW = ctx.contentWidthTwips - leftW;
        const cell = renderSignatoryCell(args[0]!, args[1]!, args[2]!, args[3]!, leftW, ctx);
        const spacer = `<w:tc><w:tcPr><w:tcW w:w="${rightW}" w:type="dxa"/></w:tcPr><w:p/></w:tc>`;
        blocks.push(renderBorderlessTable([leftW, rightW], `${cell}${spacer}`, ctx.contentWidthTwips));
        i = p;
        continue;
      }
    }

    if (cmd === 'mictosignatorypair') {
      const args: string[] = [];
      let p = afterCmd;
      for (let a = 0; a < 8; a++) {
        const res = readBraceArg(bodyTex, p);
        if (!res) break;
        args.push(res.value);
        p = res.nextPos;
      }
      if (args.length === 8) {
        flushParagraphs();
        const colW = Math.round(ctx.contentWidthTwips * 0.47);
        const gapW = ctx.contentWidthTwips - colW * 2;
        const leftCell = renderSignatoryCell(args[0]!, args[1]!, args[2]!, args[3]!, colW, ctx);
        const gapCell = `<w:tc><w:tcPr><w:tcW w:w="${gapW}" w:type="dxa"/></w:tcPr><w:p/></w:tc>`;
        const rightCell = renderSignatoryCell(args[4]!, args[5]!, args[6]!, args[7]!, colW, ctx);
        blocks.push(
          renderBorderlessTable(
            [colW, gapW, colW],
            `${leftCell}${gapCell}${rightCell}`,
            ctx.contentWidthTwips
          )
        );
        i = p;
        continue;
      }
    }

    if (cmd === 'clearpage' || cmd === 'newpage') {
      flushParagraphs();
      // Avoid duplicate consecutive page breaks
      const last = blocks[blocks.length - 1] ?? '';
      if (!last.includes('<w:br w:type="page"/>')) {
        blocks.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
      }
      i = afterCmd;
      continue;
    }

    if (cmd === 'note') {
      const arg = readBraceArg(bodyTex, afterCmd);
      if (arg) {
        flushParagraphs();
        const { xml } = renderInlineRuns(
          arg.value,
          { italic: true, color: COLORS.TextMuted },
          Math.max(18, baseHalfPt - 2)
        );
        blocks.push(makeParagraph(xml, { spaceBefore: 40, spaceAfter: 120, lineSpacing: 252 }));
        i = arg.nextPos;
        continue;
      }
    }

    if (cmd === 'vspace') {
      const arg = readBraceArg(bodyTex, afterCmd);
      if (arg) {
        // Consume standalone \vspace between paragraphs cleanly
        flushParagraphs();
        i = arg.nextPos;
        continue;
      }
    }

    // Default: inline command, keep inside textBuffer
    textBuffer += bodyTex.slice(i, afterCmd);
    i = afterCmd;
  }

  flushParagraphs();
  return blocks.join('\n');
}

function makeAnchoredBannerRun(
  relId: string,
  drawingId: number,
  name: string,
  widthEmu: number,
  heightEmu: number,
  posYEmu: number
): string {
  return `<w:r>
    <w:drawing>
      <wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="251658240" behindDoc="1" locked="0" layoutInCell="1" allowOverlap="1">
        <wp:simplePos x="0" y="0"/>
        <wp:positionH relativeFrom="page"><wp:posOffset>${BANNER_X_EMU}</wp:posOffset></wp:positionH>
        <wp:positionV relativeFrom="page"><wp:posOffset>${posYEmu}</wp:posOffset></wp:positionV>
        <wp:extent cx="${widthEmu}" cy="${heightEmu}"/>
        <wp:effectExtent l="0" t="0" r="0" b="0"/>
        <wp:wrapNone/>
        <wp:docPr id="${drawingId}" name="${escapeXml(name)}"/>
        <wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>
        <a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
          <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
            <pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
              <pic:nvPicPr>
                <pic:cNvPr id="${drawingId}" name="${escapeXml(name)}"/>
                <pic:cNvPicPr/>
              </pic:nvPicPr>
              <pic:blipFill>
                <a:blip r:embed="${relId}"/>
                <a:stretch><a:fillRect/></a:stretch>
              </pic:blipFill>
              <pic:spPr>
                <a:xfrm><a:off x="0" y="0"/><a:ext cx="${widthEmu}" cy="${heightEmu}"/></a:xfrm>
                <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
              </pic:spPr>
            </pic:pic>
          </a:graphicData>
        </a:graphic>
      </wp:anchor>
    </w:drawing>
  </w:r>`;
}

function buildHeaderXml(headerHeightEmu: number | null): string {
  const bannerRun =
    headerHeightEmu !== null
      ? makeAnchoredBannerRun(
          'rIdHeader',
          9001,
          'MICTO Header Banner',
          BANNER_WIDTH_EMU,
          headerHeightEmu,
          BANNER_MARGIN_EMU
        )
      : '';

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
  <w:p><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr>${bannerRun}</w:p>
</w:hdr>`;
}

function buildFooterXml(
  footerHeightEmu: number | null,
  docCode: string,
  includePageNumbers: boolean,
  contentWidthTwips: number
): string {
  const bannerRun =
    footerHeightEmu !== null
      ? makeAnchoredBannerRun(
          'rIdFooter',
          includePageNumbers ? 9002 : 9003,
          'MICTO Footer Banner',
          BANNER_WIDTH_EMU,
          footerHeightEmu,
          A4_HEIGHT_EMU - BANNER_MARGIN_EMU - footerHeightEmu
        )
      : '';

  const mutedProps = makeRunProps({ color: COLORS.TextMuted }, 17); // 8.5pt
  const codeRun = docCode
    ? `<w:r>${mutedProps}<w:t>${escapeXml(docCode)}</w:t></w:r>`
    : '';

  const pageNumRuns = includePageNumbers
    ? `<w:r><w:tab/></w:r>
      <w:r>${mutedProps}<w:t xml:space="preserve">Page </w:t></w:r>
      <w:r>${mutedProps}<w:fldChar w:fldCharType="begin"/></w:r>
      <w:r>${mutedProps}<w:instrText xml:space="preserve"> PAGE </w:instrText></w:r>
      <w:r>${mutedProps}<w:fldChar w:fldCharType="separate"/></w:r>
      <w:r>${mutedProps}<w:t>1</w:t></w:r>
      <w:r>${mutedProps}<w:fldChar w:fldCharType="end"/></w:r>
      <w:r>${mutedProps}<w:t xml:space="preserve"> of </w:t></w:r>
      <w:r>${mutedProps}<w:fldChar w:fldCharType="begin"/></w:r>
      <w:r>${mutedProps}<w:instrText xml:space="preserve"> NUMPAGES </w:instrText></w:r>
      <w:r>${mutedProps}<w:fldChar w:fldCharType="separate"/></w:r>
      <w:r>${mutedProps}<w:t>1</w:t></w:r>
      <w:r>${mutedProps}<w:fldChar w:fldCharType="end"/></w:r>`
    : '';

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
  <w:p>
    <w:pPr>
      <w:tabs><w:tab w:val="right" w:pos="${contentWidthTwips}"/></w:tabs>
      <w:spacing w:before="0" w:after="0"/>
    </w:pPr>
    ${bannerRun}${codeRun}${pageNumRuns}
  </w:p>
</w:ftr>`;
}

function buildStylesXml(fontSizePt: number): string {
  const halfPt = fontSizePt * 2;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="${FONT_SANS}" w:hAnsi="${FONT_SANS}" w:eastAsia="${FONT_SANS}" w:cs="${FONT_SANS}"/>
        <w:sz w:val="${halfPt}"/>
        <w:szCs w:val="${halfPt}"/>
      </w:rPr>
    </w:rPrDefault>
    <w:pPrDefault>
      <w:pPr/>
    </w:pPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:qFormat/>
    <w:rPr>
      <w:rFonts w:ascii="${FONT_SANS}" w:hAnsi="${FONT_SANS}" w:eastAsia="${FONT_SANS}" w:cs="${FONT_SANS}"/>
      <w:sz w:val="${halfPt}"/>
      <w:szCs w:val="${halfPt}"/>
    </w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/>
    <w:basedOn w:val="Normal"/>
    <w:next w:val="Normal"/>
    <w:qFormat/>
    <w:pPr><w:outlineLvl w:val="0"/></w:pPr>
    <w:rPr><w:b/><w:bCs/><w:color w:val="${COLORS.MictoBlueDark}"/><w:sz w:val="${halfPt}"/><w:szCs w:val="${halfPt}"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading2">
    <w:name w:val="heading 2"/>
    <w:basedOn w:val="Normal"/>
    <w:next w:val="Normal"/>
    <w:qFormat/>
    <w:pPr><w:outlineLvl w:val="1"/></w:pPr>
    <w:rPr><w:b/><w:bCs/><w:sz w:val="${halfPt}"/><w:szCs w:val="${halfPt}"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading3">
    <w:name w:val="heading 3"/>
    <w:basedOn w:val="Normal"/>
    <w:next w:val="Normal"/>
    <w:qFormat/>
    <w:pPr><w:outlineLvl w:val="2"/></w:pPr>
    <w:rPr><w:b/><w:bCs/><w:i/><w:iCs/><w:sz w:val="${halfPt}"/><w:szCs w:val="${halfPt}"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="ListParagraph">
    <w:name w:val="List Paragraph"/>
    <w:basedOn w:val="Normal"/>
    <w:qFormat/>
  </w:style>
</w:styles>`;
}

function buildNumberingXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:abstractNum w:abstractNumId="0">
    <w:multiLevelType w:val="hybridMultilevel"/>
    <w:lvl w:ilvl="0">
      <w:start w:val="1"/>
      <w:numFmt w:val="bullet"/>
      <w:lvlText w:val="•"/>
      <w:lvlJc w:val="left"/>
      <w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr>
      <w:rPr><w:rFonts w:ascii="${FONT_SANS}" w:hAnsi="${FONT_SANS}"/></w:rPr>
    </w:lvl>
    <w:lvl w:ilvl="1">
      <w:start w:val="1"/>
      <w:numFmt w:val="bullet"/>
      <w:lvlText w:val="◦"/>
      <w:lvlJc w:val="left"/>
      <w:pPr><w:ind w:left="1440" w:hanging="360"/></w:pPr>
      <w:rPr><w:rFonts w:ascii="${FONT_SANS}" w:hAnsi="${FONT_SANS}"/></w:rPr>
    </w:lvl>
    <w:lvl w:ilvl="2">
      <w:start w:val="1"/>
      <w:numFmt w:val="bullet"/>
      <w:lvlText w:val="▪"/>
      <w:lvlJc w:val="left"/>
      <w:pPr><w:ind w:left="2160" w:hanging="360"/></w:pPr>
      <w:rPr><w:rFonts w:ascii="${FONT_SANS}" w:hAnsi="${FONT_SANS}"/></w:rPr>
    </w:lvl>
  </w:abstractNum>
  <w:abstractNum w:abstractNumId="1">
    <w:multiLevelType w:val="hybridMultilevel"/>
    <w:lvl w:ilvl="0">
      <w:start w:val="1"/>
      <w:numFmt w:val="decimal"/>
      <w:lvlText w:val="%1."/>
      <w:lvlJc w:val="left"/>
      <w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr>
    </w:lvl>
    <w:lvl w:ilvl="1">
      <w:start w:val="1"/>
      <w:numFmt w:val="lowerLetter"/>
      <w:lvlText w:val="%2."/>
      <w:lvlJc w:val="left"/>
      <w:pPr><w:ind w:left="1440" w:hanging="360"/></w:pPr>
    </w:lvl>
    <w:lvl w:ilvl="2">
      <w:start w:val="1"/>
      <w:numFmt w:val="lowerRoman"/>
      <w:lvlText w:val="%3."/>
      <w:lvlJc w:val="left"/>
      <w:pPr><w:ind w:left="2160" w:hanging="360"/></w:pPr>
    </w:lvl>
  </w:abstractNum>
  <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
  <w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>
</w:numbering>`;
}

export async function convertTexToNativeDocx(
  options: NativeDocxOptions
): Promise<NativeDocxResult> {
  const resolvedTex = path.resolve(options.texPath);
  const resolvedOut = path.resolve(options.outputPath);

  if (!fs.existsSync(resolvedTex)) {
    throw new Error(`TeX file not found: ${resolvedTex}`);
  }

  const rawTex = await fsp.readFile(resolvedTex, 'utf8');
  const cleanedTex = stripCommentsPreservingListings(rawTex);
  const meta = parsePreamble(cleanedTex);

  const docStartMatch = cleanedTex.match(/\\begin\{document\}/);
  const docEndIdx = cleanedTex.lastIndexOf('\\end{document}');
  const bodyTex =
    docStartMatch && docStartMatch.index !== undefined
      ? cleanedTex.slice(
          docStartMatch.index + docStartMatch[0].length,
          docEndIdx !== -1 ? docEndIdx : undefined
        )
      : cleanedTex;

  // Margins matching styles/micto-doc.sty exactly
  const isCompact = meta.mode === 'compact';
  const marginLR = isCompact ? 1123 : 1440; // 0.78in or 1in
  const marginTop = isCompact ? 2131 : 2232; // 1.48in or 1.55in
  const marginBottom = isCompact ? 1613 : 1699; // 1.12in or 1.18in
  const contentWidthTwips = A4_WIDTH_TWIPS - marginLR * 2;

  const ctx: BuildContext = {
    meta,
    texDir: path.dirname(resolvedTex),
    assetsDir: path.resolve(options.assetsDir),
    stylesDir: path.resolve(options.stylesDir),
    contentWidthTwips,
    sectionCount: 0,
    subsectionCount: 0,
    tableCount: 0,
    figureCount: 0,
    listingCount: 0,
    nextDrawingId: 100,
    media: []
  };

  const bodyXml = await parseBodyToWordXml(bodyTex, ctx);

  // Load official MICTO letterhead & footer PNGs if letterhead is enabled
  let headerPng: Buffer | null = null;
  let footerPng: Buffer | null = null;
  let headerHeightEmu: number | null = null;
  let footerHeightEmu: number | null = null;

  if (meta.letterhead) {
    const hPath = path.join(ctx.assetsDir, 'header.png');
    const fPath = path.join(ctx.assetsDir, 'footer.png');
    if (fs.existsSync(hPath)) {
      headerPng = await fsp.readFile(hPath);
      const dims = readImageDimensions(headerPng, 'png');
      headerHeightEmu = Math.round((BANNER_WIDTH_EMU * dims.height) / Math.max(1, dims.width));
    }
    if (fs.existsSync(fPath)) {
      footerPng = await fsp.readFile(fPath);
      const dims = readImageDimensions(footerPng, 'png');
      footerHeightEmu = Math.round((BANNER_WIDTH_EMU * dims.height) / Math.max(1, dims.width));
    }
  }

  const sectPrRefs: string[] = [
    '<w:headerReference w:type="default" r:id="rIdHdr1"/>',
    '<w:footerReference w:type="default" r:id="rIdFtr1"/>'
  ];
  if (meta.suppressFirstPageNum) {
    sectPrRefs.push(
      '<w:headerReference w:type="first" r:id="rIdHdr1"/>',
      '<w:footerReference w:type="first" r:id="rIdFtr2"/>'
    );
  }

  // OpenXML requires <w:body> to end with a <w:p> before <w:sectPr>
  const safeBodyXml = bodyXml.trimEnd().endsWith('</w:p>') ? bodyXml : `${bodyXml}\n<w:p/>`;

  // Strict ECMA-376 CT_SectPr sequence: headerReference/footerReference -> pgSz -> pgMar -> titlePg
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
  <w:body>
${safeBodyXml}
    <w:sectPr>
      ${sectPrRefs.join('\n      ')}
      <w:pgSz w:w="${A4_WIDTH_TWIPS}" w:h="${A4_HEIGHT_TWIPS}"/>
      <w:pgMar w:top="${marginTop}" w:right="${marginLR}" w:bottom="${marginBottom}" w:left="${marginLR}" w:header="284" w:footer="1190" w:gutter="0"/>
      ${meta.suppressFirstPageNum ? '<w:titlePg/>' : ''}
    </w:sectPr>
  </w:body>
</w:document>`;

  const docRels: string[] = [
    '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>',
    '<Relationship Id="rIdNumbering" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>',
    '<Relationship Id="rIdSettings" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>',
    '<Relationship Id="rIdHdr1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>',
    '<Relationship Id="rIdFtr1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>'
  ];
  if (meta.suppressFirstPageNum) {
    docRels.push(
      '<Relationship Id="rIdFtr2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer2.xml"/>'
    );
  }
  for (const m of ctx.media) {
    docRels.push(
      `<Relationship Id="${m.relId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${m.fileName}"/>`
    );
  }

  const extraExts = new Set<string>(ctx.media.map((m) => m.ext));
  const imageDefaults = [
    '<Default Extension="png" ContentType="image/png"/>',
    ...(extraExts.has('jpg') || extraExts.has('jpeg')
      ? [
          '<Default Extension="jpg" ContentType="image/jpeg"/>',
          '<Default Extension="jpeg" ContentType="image/jpeg"/>'
        ]
      : [])
  ];

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  ${imageDefaults.join('\n  ')}
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>
  <Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>
  <Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>
  <Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
  ${meta.suppressFirstPageNum ? '<Override PartName="/word/footer2.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' : ''}
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  // Do NOT emit <w:updateFields w:val="true"/> — it triggers Word's
  // "This document contains fields that may refer to other files" warning on every open.
  // <w:doNotExpandShiftReturn/> prevents Word from stretching lines ending with \\ in justified paragraphs.
  const settingsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:compat>
    <w:doNotExpandShiftReturn/>
    <w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/>
  </w:compat>
</w:settings>`;

  const entries: ZipEntry[] = [
    { name: '[Content_Types].xml', data: Buffer.from(contentTypesXml, 'utf8'), compress: true },
    { name: '_rels/.rels', data: Buffer.from(rootRelsXml, 'utf8'), compress: true },
    { name: 'word/document.xml', data: Buffer.from(documentXml, 'utf8'), compress: true },
    {
      name: 'word/_rels/document.xml.rels',
      data: Buffer.from(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n  ${docRels.join('\n  ')}\n</Relationships>`,
        'utf8'
      ),
      compress: true
    },
    { name: 'word/styles.xml', data: Buffer.from(buildStylesXml(meta.fontSizePt), 'utf8'), compress: true },
    { name: 'word/numbering.xml', data: Buffer.from(buildNumberingXml(), 'utf8'), compress: true },
    { name: 'word/settings.xml', data: Buffer.from(settingsXml, 'utf8'), compress: true },
    { name: 'word/header1.xml', data: Buffer.from(buildHeaderXml(headerHeightEmu), 'utf8'), compress: true },
    {
      name: 'word/footer1.xml',
      data: Buffer.from(
        buildFooterXml(footerHeightEmu, meta.docCode, true, contentWidthTwips),
        'utf8'
      ),
      compress: true
    }
  ];

  if (headerPng) {
    entries.push(
      {
        name: 'word/_rels/header1.xml.rels',
        data: Buffer.from(
          `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n  <Relationship Id="rIdHeader" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/header.png"/>\n</Relationships>`,
          'utf8'
        ),
        compress: true
      },
      { name: 'word/media/header.png', data: headerPng, compress: false }
    );
  }

  if (footerPng) {
    const ftrRelXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n  <Relationship Id="rIdFooter" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/footer.png"/>\n</Relationships>`;
    entries.push(
      { name: 'word/_rels/footer1.xml.rels', data: Buffer.from(ftrRelXml, 'utf8'), compress: true },
      { name: 'word/media/footer.png', data: footerPng, compress: false }
    );
    if (meta.suppressFirstPageNum) {
      entries.push({
        name: 'word/_rels/footer2.xml.rels',
        data: Buffer.from(ftrRelXml, 'utf8'),
        compress: true
      });
    }
  }

  if (meta.suppressFirstPageNum) {
    entries.push({
      name: 'word/footer2.xml',
      data: Buffer.from(
        buildFooterXml(footerHeightEmu, meta.docCode, false, contentWidthTwips),
        'utf8'
      ),
      compress: true
    });
  }

  for (const m of ctx.media) {
    entries.push({
      name: `word/media/${m.fileName}`,
      data: m.data,
      compress: false
    });
  }

  await fsp.mkdir(path.dirname(resolvedOut), { recursive: true });
  await fsp.writeFile(resolvedOut, createZipBuffer(entries));

  return {
    outputPath: resolvedOut,
    mode: meta.mode,
    sections: ctx.sectionCount,
    tables: ctx.tableCount,
    figures: ctx.figureCount
  };
}
