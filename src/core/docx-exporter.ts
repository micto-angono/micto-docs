import { spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

export type EditableDocxEngine = 'auto' | 'word' | 'pdf2docx' | 'libreoffice';

export interface ExportDocxOptions {
  pdfPath: string;
  outputPath: string;
  exact?: boolean;
  dpi?: number;
  engine?: EditableDocxEngine;
}

export interface ExportDocxResult {
  outputPath: string;
  mode: 'editable' | 'exact';
  engineUsed: string;
  pageCount?: number;
}

export interface DocxToolStatus {
  wordAvailable: boolean;
  pdftoppmAvailable: boolean;
  ghostscriptCommand: string | null;
  pdf2docxAvailable: boolean;
  libreOfficeCommand: string | null;
}

interface ZipEntry {
  name: string;
  data: Buffer;
  compress: boolean;
}

// Standard IEEE 802.3 CRC32 lookup table for PKZIP headers
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = (CRC32_TABLE[(crc ^ buf[i]!) & 0xff]! ^ (crc >>> 8)) >>> 0;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function createZipBuffer(entries: ZipEntry[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name.replace(/\\/g, '/'), 'utf8');
    const rawData = entry.data;
    const method = entry.compress ? 8 : 0;
    const payload = entry.compress ? zlib.deflateRawSync(rawData) : rawData;
    const checksum = crc32(rawData);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // local file header signature
    localHeader.writeUInt16LE(20, 4); // version needed to extract (2.0)
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(0, 10); // mod time
    localHeader.writeUInt16LE(0, 12); // mod date
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(rawData.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra length

    localParts.push(localHeader, nameBuf, payload);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // central file header signature
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(rawData.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra length
    centralHeader.writeUInt16LE(0, 32); // comment length
    centralHeader.writeUInt16LE(0, 34); // disk number
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE(0, 38); // external attrs
    centralHeader.writeUInt32LE(offset, 42); // relative offset of local header

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralSize = centralParts.reduce((sum, b) => sum + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // end of central dir signature
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

function runCommand(
  command: string,
  args: string[],
  options: { cwd?: string; env?: NodeJS.ProcessEnv; timeoutMs?: number } = {}
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;

    const timer =
      options.timeoutMs && options.timeoutMs > 0
        ? setTimeout(() => {
            timedOut = true;
            child.kill();
          }, options.timeoutMs)
        : null;

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on('error', (err) => {
      if (timer) clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      if (timer) clearTimeout(timer);
      if (timedOut) {
        reject(
          new Error(
            `${command} timed out after ${Math.round((options.timeoutMs ?? 0) / 1000)}s.`
          )
        );
        return;
      }
      resolve({ code: code ?? 1, stdout, stderr });
    });
  });
}

async function commandExists(command: string, args: string[]): Promise<boolean> {
  try {
    const res = await runCommand(command, args);
    return res.code === 0;
  } catch {
    return false;
  }
}

async function detectWindowsWord(): Promise<boolean> {
  if (process.platform !== 'win32') {
    return false;
  }
  try {
    const res = await runCommand('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      "if (Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\Winword.exe' -ErrorAction SilentlyContinue) { exit 0 } else { exit 1 }"
    ]);
    return res.code === 0;
  } catch {
    return false;
  }
}

export async function detectDocxTools(): Promise<DocxToolStatus> {
  const [wordAvailable, pdftoppmAvailable, gsWin, gsUnix, pdf2docxAvailable, soffice, libreoffice] =
    await Promise.all([
      detectWindowsWord(),
      commandExists('pdftoppm', ['-v']),
      process.platform === 'win32'
        ? commandExists('gswin64c', ['--version'])
        : Promise.resolve(false),
      commandExists('gs', ['--version']),
      commandExists('pdf2docx', ['--help']),
      commandExists('soffice', ['--version']),
      commandExists('libreoffice', ['--version'])
    ]);

  return {
    wordAvailable,
    pdftoppmAvailable,
    ghostscriptCommand: gsWin ? 'gswin64c' : gsUnix ? 'gs' : null,
    pdf2docxAvailable,
    libreOfficeCommand: soffice ? 'soffice' : libreoffice ? 'libreoffice' : null
  };
}

function buildExactA4DocxBuffer(pagePngs: Buffer[]): Buffer {
  // Exact A4 dimensions: 210mm x 297mm
  const a4WidthTwips = 11906;
  const a4HeightTwips = 16838;
  const a4WidthEmu = 7560000; // 210 * 36000
  const a4HeightEmu = 10692000; // 297 * 36000

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const docRelLines = pagePngs
    .map(
      (_buf, idx) =>
        `  <Relationship Id="rId${idx + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/page-${idx + 1}.png"/>`
    )
    .join('\n');

  const docRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${docRelLines}
</Relationships>`;

  const pageParagraphs = pagePngs
    .map((_buf, idx) => {
      const pageNum = idx + 1;
      const pageBreakRun =
        pageNum < pagePngs.length ? `<w:r><w:br w:type="page"/></w:r>` : '';

      return `    <w:p>
      <w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/></w:pPr>
      <w:r>
        <w:drawing>
          <wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="${251658240 + pageNum}" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1">
            <wp:simplePos x="0" y="0"/>
            <wp:positionH relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionH>
            <wp:positionV relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionV>
            <wp:extent cx="${a4WidthEmu}" cy="${a4HeightEmu}"/>
            <wp:effectExtent l="0" t="0" r="0" b="0"/>
            <wp:wrapNone/>
            <wp:docPr id="${pageNum}" name="MICTO Page ${pageNum}"/>
            <wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>
            <a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
              <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
                <pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
                  <pic:nvPicPr>
                    <pic:cNvPr id="${pageNum}" name="page-${pageNum}.png"/>
                    <pic:cNvPicPr/>
                  </pic:nvPicPr>
                  <pic:blipFill>
                    <a:blip r:embed="rId${pageNum}"/>
                    <a:stretch><a:fillRect/></a:stretch>
                  </pic:blipFill>
                  <pic:spPr>
                    <a:xfrm><a:off x="0" y="0"/><a:ext cx="${a4WidthEmu}" cy="${a4HeightEmu}"/></a:xfrm>
                    <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
                  </pic:spPr>
                </pic:pic>
              </a:graphicData>
            </a:graphic>
          </wp:anchor>
        </w:drawing>
      </w:r>${pageBreakRun}
    </w:p>`;
    })
    .join('\n');

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">
  <w:body>
${pageParagraphs}
    <w:sectPr>
      <w:pgSz w:w="${a4WidthTwips}" w:h="${a4HeightTwips}"/>
      <w:pgMar w:top="0" w:right="0" w:bottom="0" w:left="0" w:header="0" w:footer="0" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  const entries: ZipEntry[] = [
    { name: '[Content_Types].xml', data: Buffer.from(contentTypesXml, 'utf8'), compress: true },
    { name: '_rels/.rels', data: Buffer.from(rootRelsXml, 'utf8'), compress: true },
    { name: 'word/document.xml', data: Buffer.from(documentXml, 'utf8'), compress: true },
    { name: 'word/_rels/document.xml.rels', data: Buffer.from(docRelsXml, 'utf8'), compress: true }
  ];

  for (let i = 0; i < pagePngs.length; i++) {
    entries.push({
      name: `word/media/page-${i + 1}.png`,
      data: pagePngs[i]!,
      compress: false // PNGs are already compressed
    });
  }

  return createZipBuffer(entries);
}

async function renderPdfPagesToPng(
  pdfPath: string,
  dpi: number,
  tools: DocxToolStatus
): Promise<{ pngBuffers: Buffer[]; engineUsed: string }> {
  const tempDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'micto-docx-exact-'));
  try {
    const prefix = path.join(tempDir, 'page');
    let engineUsed = '';

    if (tools.pdftoppmAvailable) {
      const res = await runCommand('pdftoppm', ['-png', '-r', String(dpi), pdfPath, prefix]);
      if (res.code !== 0) {
        throw new Error(`pdftoppm failed (exit ${res.code}): ${res.stderr || res.stdout}`);
      }
      engineUsed = `pdftoppm (${dpi} DPI)`;
    } else if (tools.ghostscriptCommand) {
      const res = await runCommand(tools.ghostscriptCommand, [
        '-dSAFER',
        '-dBATCH',
        '-dNOPAUSE',
        '-sDEVICE=png16m',
        `-r${dpi}`,
        `-sOutputFile=${prefix}-%03d.png`,
        pdfPath
      ]);
      if (res.code !== 0) {
        throw new Error(
          `${tools.ghostscriptCommand} failed (exit ${res.code}): ${res.stderr || res.stdout}`
        );
      }
      engineUsed = `${tools.ghostscriptCommand} (${dpi} DPI)`;
    } else {
      throw new Error(
        'Exact 1:1 .docx export requires pdftoppm (included with TeX Live / Poppler) or Ghostscript in PATH.'
      );
    }

    const files = (await fsp.readdir(tempDir))
      .filter((f) => f.endsWith('.png'))
      .sort((a, b) => {
        const numA = Number(a.match(/(\d+)\.png$/)?.[1] ?? 0);
        const numB = Number(b.match(/(\d+)\.png$/)?.[1] ?? 0);
        return numA - numB;
      });

    if (files.length === 0) {
      throw new Error('PDF rasterizer produced no page PNGs.');
    }

    const pngBuffers: Buffer[] = [];
    for (const file of files) {
      pngBuffers.push(await fsp.readFile(path.join(tempDir, file)));
    }
    return { pngBuffers, engineUsed };
  } finally {
    await fsp.rm(tempDir, { recursive: true, force: true });
  }
}

async function convertViaMicrosoftWord(pdfPath: string, outputPath: string): Promise<void> {
  if (process.platform !== 'win32') {
    throw new Error('Microsoft Word COM conversion is only available on Windows.');
  }

  const psScript = [
    "$ErrorActionPreference = 'Stop'",
    '$pdfPath = $env:MICTO_PDF_PATH',
    '$docxPath = $env:MICTO_DOCX_PATH',
    '$beforePids = @(Get-Process WINWORD -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Id)',
    '$word = $null',
    '$doc = $null',
    'try {',
    '  $word = New-Object -ComObject Word.Application',
    '  $word.Visible = $false',
    '  $word.DisplayAlerts = 0',
    '  $word.Options.ConfirmConversions = $false',
    '  $word.Options.DoNotPromptForConvert = $true',
    '  $word.AutomationSecurity = 3',
    '  $doc = $word.Documents.Open($pdfPath, $false, $true, $false)',
    '  $doc.SaveAs2([ref]$docxPath, [ref]16)',
    '} finally {',
    '  if ($doc -ne $null) {',
    '    try { $doc.Close($false) } catch {}',
    '    try { [System.Runtime.InteropServices.Marshal]::ReleaseComObject($doc) | Out-Null } catch {}',
    '  }',
    '  if ($word -ne $null) {',
    '    try { $word.Quit() } catch {}',
    '    try { [System.Runtime.InteropServices.Marshal]::ReleaseComObject($word) | Out-Null } catch {}',
    '  }',
    '  $afterProcs = @(Get-Process WINWORD -ErrorAction SilentlyContinue | Where-Object { $beforePids -notcontains $_.Id -and $_.MainWindowHandle -eq 0 })',
    '  foreach ($p in $afterProcs) {',
    '    try { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue } catch {}',
    '  }',
    '}'
  ].join('\n');

  let res: { code: number; stdout: string; stderr: string };
  try {
    res = await runCommand(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', psScript],
      {
        timeoutMs: 90_000,
        env: {
          ...process.env,
          MICTO_PDF_PATH: path.resolve(pdfPath),
          MICTO_DOCX_PATH: path.resolve(outputPath)
        }
      }
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Microsoft Word PDF-to-DOCX conversion timed out or failed (${msg}). If Microsoft Word prompted "Word will now convert your PDF...", click OK and check "Don't show this message again", or use "--exact" / "--engine pdf2docx" for fully headless conversion.`
    );
  }

  if (res.code !== 0 || !fs.existsSync(outputPath)) {
    throw new Error(
      `Microsoft Word PDF-to-DOCX conversion failed: ${(res.stderr || res.stdout).trim() || `exit code ${res.code}`}`
    );
  }
}

async function convertViaPdf2Docx(pdfPath: string, outputPath: string): Promise<void> {
  const res = await runCommand('pdf2docx', ['convert', pdfPath, outputPath]);
  if (res.code !== 0 || !fs.existsSync(outputPath)) {
    throw new Error(
      `pdf2docx conversion failed: ${(res.stderr || res.stdout).trim() || `exit code ${res.code}`}`
    );
  }
}

async function convertViaLibreOffice(
  command: string,
  pdfPath: string,
  outputPath: string
): Promise<void> {
  const tempDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'micto-lo-docx-'));
  try {
    const res = await runCommand(command, [
      '--headless',
      '--infilter=writer_pdf_import',
      '--convert-to',
      'docx',
      '--outdir',
      tempDir,
      pdfPath
    ]);
    const generatedName = `${path.basename(pdfPath, path.extname(pdfPath))}.docx`;
    const generatedPath = path.join(tempDir, generatedName);

    if (res.code !== 0 || !fs.existsSync(generatedPath)) {
      throw new Error(
        `LibreOffice conversion failed: ${(res.stderr || res.stdout).trim() || `exit code ${res.code}`}`
      );
    }

    await fsp.mkdir(path.dirname(outputPath), { recursive: true });
    await fsp.copyFile(generatedPath, outputPath);
  } finally {
    await fsp.rm(tempDir, { recursive: true, force: true });
  }
}

export async function exportPdfToDocx(
  options: ExportDocxOptions
): Promise<ExportDocxResult> {
  const resolvedPdf = path.resolve(options.pdfPath);
  const resolvedOut = path.resolve(options.outputPath);

  if (!fs.existsSync(resolvedPdf)) {
    throw new Error(`PDF file not found: ${resolvedPdf}`);
  }

  await fsp.mkdir(path.dirname(resolvedOut), { recursive: true });
  const tools = await detectDocxTools();

  if (options.exact) {
    const dpi = options.dpi ?? 300;
    const { pngBuffers, engineUsed } = await renderPdfPagesToPng(resolvedPdf, dpi, tools);
    const docxBuffer = buildExactA4DocxBuffer(pngBuffers);
    await fsp.writeFile(resolvedOut, docxBuffer);
    return {
      outputPath: resolvedOut,
      mode: 'exact',
      engineUsed,
      pageCount: pngBuffers.length
    };
  }

  const engine = options.engine ?? 'auto';

  if (engine === 'word') {
    await convertViaMicrosoftWord(resolvedPdf, resolvedOut);
    return { outputPath: resolvedOut, mode: 'editable', engineUsed: 'Microsoft Word' };
  }

  if (engine === 'pdf2docx') {
    await convertViaPdf2Docx(resolvedPdf, resolvedOut);
    return { outputPath: resolvedOut, mode: 'editable', engineUsed: 'pdf2docx' };
  }

  if (engine === 'libreoffice') {
    const cmd = tools.libreOfficeCommand ?? 'soffice';
    await convertViaLibreOffice(cmd, resolvedPdf, resolvedOut);
    return { outputPath: resolvedOut, mode: 'editable', engineUsed: 'LibreOffice' };
  }

  // Auto mode priority: Microsoft Word (Windows) -> pdf2docx -> LibreOffice
  if (tools.wordAvailable) {
    await convertViaMicrosoftWord(resolvedPdf, resolvedOut);
    return { outputPath: resolvedOut, mode: 'editable', engineUsed: 'Microsoft Word' };
  }
  if (tools.pdf2docxAvailable) {
    await convertViaPdf2Docx(resolvedPdf, resolvedOut);
    return { outputPath: resolvedOut, mode: 'editable', engineUsed: 'pdf2docx' };
  }
  if (tools.libreOfficeCommand) {
    await convertViaLibreOffice(tools.libreOfficeCommand, resolvedPdf, resolvedOut);
    return { outputPath: resolvedOut, mode: 'editable', engineUsed: 'LibreOffice' };
  }

  throw new Error(
    'No editable PDF-to-DOCX converter found. Install Microsoft Word (Windows), pdf2docx (`pip install pdf2docx`), or LibreOffice — or use `--exact` for 1:1 visual Word pages.'
  );
}
