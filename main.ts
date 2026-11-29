// Gizmo Forge hand-in program (Node 22, standard library only).
//
// Copies game/ and screenshots/ from beside this file into the output directory
// (/output in the grader, MAKEFUN_OUTPUT_DIR locally) and writes dossier.json
// with the vendored make.fun library, under the scorer's own caps so a refusal
// here is a refusal there. Both grader runs must write the same bytes: the copy
// is a plain file copy and buildDossier is deterministic, so they do.

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  console.error(refusalHints(out, caps));
  process.exitCode = 1;
}

// A short local diagnosis when buildDossier refuses: the usual caps, checked
// directly so the maker sees every problem at once instead of the first one.
function refusalHints(dir: string, caps: DossierCaps): string {
  const lines: string[] = [];
  const walk = (path: string, prefix: string): { entries: number; bytes: number } => {
    let entries = 0;
    let bytes = 0;
    let names: string[] = [];
    try {
      names = readdirSync(path);
    } catch {
      lines.push(`  ${prefix}/ cannot be read`);
      return { entries, bytes };
    }
    for (const name of names) {
      entries++;
      const child = join(path, name);
      const stat = lstatSync(child);
      if (stat.isDirectory()) {
        const sub = walk(child, `${prefix}/${name}`);
        entries += sub.entries;
        bytes += sub.bytes;
      } else if (stat.isFile()) {
        bytes += stat.size;
      } else {
        lines.push(`  ${prefix}/${name} is a link or special file`);
      }
    }
    return { entries, bytes };
  };
  const game = walk(join(dir, 'game'), 'game');
  if (game.entries > (caps.game_max_files ?? Infinity)) {
    lines.push(`  game/ has ${game.entries} entries (max ${caps.game_max_files})`);
  }
  if (game.bytes > (caps.game_max_bytes ?? Infinity)) {
    lines.push(`  game/ files total ${game.bytes} bytes (max ${caps.game_max_bytes})`);
  }
  let shots: string[] = [];
  try {
    shots = readdirSync(join(dir, 'screenshots')).filter((n) => !n.startsWith('.'));
  } catch {
    lines.push('  screenshots/ cannot be read');
  }
  if (shots.length > (caps.screenshots?.max ?? 4)) {
    lines.push(`  screenshots/ has ${shots.length} files (max ${caps.screenshots?.max})`);
  }
  for (const name of shots) {
    const size = lstatSync(join(dir, 'screenshots', name)).size;
    if (size > (caps.screenshots?.max_bytes ?? Infinity)) {
      lines.push(`  screenshots/${name} is ${size} bytes (max ${caps.screenshots?.max_bytes})`);
    }
  }
  return lines.length > 0 ? `Likely refusals:\n${lines.join('\n')}` : '(no local cap explains it)';
}
