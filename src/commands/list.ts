import pc from 'picocolors';
import { loadKitManifest } from '../core/manifest.js';

export function runListCommand(): void {
  const manifest = loadKitManifest();

  console.log(pc.bold('Official MICTO Angono LGU Templates:\n'));
  for (const t of manifest.templates) {
    console.log(
      `  ${pc.cyan(t.id.padEnd(10))} ${pc.dim(`[${t.number}]`)} ${pc.bold(t.label)} ${pc.dim(`(${t.codePrefix}, ${t.mode})`)}`
    );
    console.log(`             ${pc.dim(t.description)}`);
  }

  console.log(pc.bold('\nWorkflow Presets (use with --preset <id>):\n'));
  for (const pr of manifest.presets) {
    console.log(
      `  ${pc.green(pr.id.padEnd(13))} ${pc.bold(pr.label)} ${pc.dim(`-> ${pr.templates.join(', ')}`)}`
    );
  }
}
