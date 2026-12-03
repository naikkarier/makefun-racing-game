// Emberline GP hand-in program (Node 22, standard library only).
// The game is the game/ folder beside this file: plain static files a desktop
// browser plays offline. This program copies game/ and screenshots/ to the
// output directory and writes dossier.json there with the vendored make.fun
// library, so the judge reads exactly the screenshots and source outline the
// library builds from those files.
//
// Local run:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, INDEX_HTML_MAX_BYTES, type DossierCaps } from './vendor/makefun-game.ts';

const entryDir = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

function copyEntryFiles(): void {
  mkdirSync(outputDir, { recursive: true });
  cpSync(join(entryDir, 'game'), join(outputDir, 'game'), { recursive: true });
  mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
  const shotsSource = join(entryDir, 'screenshots');
  if (existsSync(shotsSource)) {
    cpSync(shotsSource, join(outputDir, 'screenshots'), { recursive: true });
  }
}

// The gate caps from the bounty rules: the text cap shapes the dossier bytes,
// the rest refuse an entry the scorer would refuse.
const dossierCaps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

copyEntryFiles();
try {
  const dossierBytes = buildDossier(outputDir, dossierCaps);
  writeFileSync(join(outputDir, 'dossier.json'), dossierBytes);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // The library stops at its first refusal. List every problem the entry has,
  // each with the measured value beside its cap, so a local run shows all the
  // fixes at once instead of one per run.
  console.error(describeRefusals(outputDir, dossierCaps, err));
  process.exitCode = 1;
}

function describeRefusals(dir: string, caps: DossierCaps, err: DossierError): string {
  const problems: string[] = [];
  const num = (v: number): string => v.toLocaleString('en-US');
  const gameDir = join(dir, 'game');
  let gameEntries = 0;
  let gameBytes = 0;
  let indexBytes = -1;
  const walk = (rel: string): void => {
    let listing;
    try {
      listing = readdirSync(rel === '' ? gameDir : join(gameDir, rel), { withFileTypes: true });
    } catch {
      problems.push(`game/${rel} cannot be read`);
      return;
    }
    for (const entry of listing) {
      const path = rel === '' ? entry.name : `${rel}/${entry.name}`;
      gameEntries++;
      const pathBytes = Buffer.byteLength(path);
      if (pathBytes > (caps.game_path_max_bytes ?? 1000)) {
        problems.push(`game/${path}: path of ${num(pathBytes)} bytes (max ${num(caps.game_path_max_bytes ?? 1000)})`);
      }
      const stat = lstatSync(join(gameDir, path));
      if (stat.isDirectory()) walk(path);
      else if (stat.isFile()) {
        gameBytes += stat.size;
        if (path === 'index.html') indexBytes = stat.size;
      } else {
        problems.push(`game/${path}: a symbolic link or special file (game/ holds plain files only)`);
      }
    }
  };
  if (!existsSync(gameDir)) problems.push('game/ is missing (the playable static files live there)');
  else walk('');
  if (gameEntries > (caps.game_max_files ?? 993)) {
    problems.push(`game/ has ${num(gameEntries)} files and directories (max ${num(caps.game_max_files ?? 993)})`);
  }
  if (gameBytes > (caps.game_max_bytes ?? 50331648)) {
    problems.push(`game/ files come to ${num(gameBytes)} bytes (max ${num(caps.game_max_bytes ?? 50331648)})`);
  }
  if (indexBytes < 0) problems.push('game/index.html is missing (the page a browser opens)');
  else if (indexBytes > INDEX_HTML_MAX_BYTES) {
    problems.push(`game/index.html is ${num(indexBytes)} bytes (max ${num(INDEX_HTML_MAX_BYTES)})`);
  }
  const shotsDir = join(dir, 'screenshots');
  if (!existsSync(shotsDir)) {
    problems.push('screenshots/ is missing (it holds 3 or 4 renders, the first by name the cover)');
  } else {
    const shots = readdirSync(shotsDir, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    const maxShots = caps.screenshots?.max ?? 4;
    const maxShotBytes = caps.screenshots?.max_bytes ?? 262144;
    if (shots.length === 0) problems.push('screenshots/ holds no image');
    if (shots.length > maxShots) problems.push(`screenshots/ has ${num(shots.length)} files (max ${num(maxShots)}): ${shots.join(', ')}`);
    for (const name of shots) {
      const bytes = lstatSync(join(shotsDir, name)).size;
      if (bytes > maxShotBytes) problems.push(`screenshots/${name} is ${num(bytes)} bytes (max ${num(maxShotBytes)})`);
    }
  }
  if (problems.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written: the entry is refused (${problems.length} ${problems.length === 1 ? 'reason' : 'reasons'}):`,
    ...problems.map((line) => `  ${line}`),
    `(the library stopped at the first it met: ${err.message})`,
  ].join('\n');
}
