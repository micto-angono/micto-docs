#!/usr/bin/env node
import { Command } from 'commander';
import pc from 'picocolors';
import { runAddCommand } from './commands/add.js';
import { runBuildCommand } from './commands/build.js';
import { runDoctorCommand } from './commands/doctor.js';
import { runExportCommand } from './commands/export.js';
import { runInitCommand } from './commands/init.js';
import { runLintCommand } from './commands/lint.js';
import { runListCommand } from './commands/list.js';
import { runSyncCommand } from './commands/sync.js';
import { loadPackageVersion } from './core/manifest.js';

const program = new Command();

program
  .name('micto')
  .description(
    'CLI tool to scaffold, lint, build, and maintain official MICTO Angono LGU LaTeX documents and Antigravity AI agent skills.'
  )
  .version(loadPackageVersion());

program
  .command('init [directory]')
  .description('Create a self-contained MICTO document workspace with working documents, assets, styles, and AI skills')
  .option('-d, --docs <ids>', 'Comma-separated template IDs (e.g. proposal,tor,letter)')
  .option('-p, --preset <id>', 'Use a preset bundle (procurement, it-ops, executive, planning, full)')
  .option('-n, --name <title>', 'Project display title')
  .option('--office <code>', 'Office prefix for control codes (default: MICTO)')
  .option('--year <year>', 'Control code year (default: current year)')
  .option('--no-letterhead', 'Configure templates with noletterhead (for pre-printed paper)')
  .option('--no-agents', 'Omit AGENTS.md and .agents/skills/ from the generated workspace')
  .option('--signatory-name <name>', 'Default signatory full name')
  .option('--signatory-title <title>', 'Default signatory title/designation')
  .option('-y, --yes', 'Non-interactive mode using defaults')
  .option('-f, --force', 'Allow scaffolding into a non-empty directory')
  .action(async (directory, opts, cmd) => {
    const letterhead =
      cmd.getOptionValueSource('letterhead') === 'cli' ? opts.letterhead : undefined;
    const agents =
      cmd.getOptionValueSource('agents') === 'cli' ? opts.agents : undefined;
    await runInitCommand(directory, { ...opts, letterhead, agents });
  });

program
  .command('add [template] [name]')
  .description('Scaffold a new document in docs/<name>/ inside an existing MICTO workspace')
  .option('-t, --title <title>', 'Custom PDF metadata title')
  .option('--no-letterhead', 'Use pre-printed paper mode (noletterhead) for this document')
  .option('-f, --force', 'Overwrite existing docs/<name>/main.tex')
  .action(async (template, name, opts, cmd) => {
    const letterhead =
      cmd.getOptionValueSource('letterhead') === 'cli' ? opts.letterhead : undefined;
    await runAddCommand(template, name, { ...opts, letterhead });
  });

program
  .command('build [file]')
  .description('Compile a MICTO LaTeX document (or all docs/) to PDF (2-pass pdfLaTeX) + editable Word (.docx)')
  .option('-a, --all', 'Compile all .tex files under docs/')
  .option('-c, --clean', 'Remove auxiliary LaTeX build files after compilation')
  .option('--passes <count>', 'Number of pdfLaTeX passes (default: 2)', '2')
  .option('--no-docx', 'Build PDF only (skip editable .docx generation)')
  .option('-w, --watch', 'Watch the target .tex file and recompile on save')
  .action(async (file, opts) => {
    await runBuildCommand(file, opts);
  });

program
  .command('export [file]')
  .description('Export a MICTO document (.tex or .pdf) to Word (.docx): native editable Word by default, or --exact 1:1 visual pages')
  .option('-a, --all', 'Export all .tex files under docs/')
  .option('-o, --output <path>', 'Custom output .docx path (single-file mode)')
  .option('--exact', 'Produce exact 1:1 pixel-identical A4 .docx pages (non-editable 300 DPI images)')
  .option('--dpi <number>', 'Raster DPI for --exact mode (default: 300)', '300')
  .option('--engine <engine>', 'Editable converter engine: native (default), word, pdf2docx, libreoffice', 'native')
  .option('--no-build', 'Skip pdfLaTeX build and reuse existing .pdf (PDF-backed modes only)')
  .option('-c, --clean', 'Remove auxiliary LaTeX files after compiling')
  .action(async (file, opts) => {
    await runExportCommand(file, opts);
  });

program
  .command('lint [file]')
  .description('Check .tex files for leftover \\note{}, [TBD], or unfilled template placeholders')
  .option('-a, --all', 'Lint all .tex files under docs/')
  .option('--strict', 'Exit with non-zero code on warnings as well as errors')
  .action(async (file, opts) => {
    await runLintCommand(file, opts);
  });

program
  .command('doctor')
  .description('Verify Node.js, pdfLaTeX, and required TeX packages for micto-doc.sty')
  .action(async () => {
    await runDoctorCommand();
  });

program
  .command('sync')
  .description('Refresh styles/, assets/, AGENTS.md, and .agents/skills/ from the installed CLI without touching docs/')
  .option('--no-agents', 'Skip syncing AGENTS.md and .agents/skills/')
  .option('--dry-run', 'Show what would be updated without modifying files')
  .action(async (opts, cmd) => {
    const agents =
      cmd.getOptionValueSource('agents') === 'cli' ? opts.agents : undefined;
    await runSyncCommand({ ...opts, agents });
  });

program
  .command('list')
  .alias('ls')
  .description('List all available MICTO document templates and workflow presets')
  .action(() => {
    runListCommand();
  });

program.parseAsync(process.argv).catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(pc.red(`Error: ${message}`));
  process.exit(1);
});
