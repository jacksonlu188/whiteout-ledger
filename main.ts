// WHITEOUT LEDGER entrypoint (Node 22, standard library only).
// The game is the static site in game/ — polar-night medevac flying out of Resolute Bay:
// 9 missions / 27 stages, 4 aircraft, 18 upgrades, 24 feats, one deep core loop
// (take off, navigate beacons, mind fuel and wing ice, decide at the storm cell,
// land for a grade, read the WHAT HAPPENED report).
// This program hands the entry in: it copies game/ and screenshots/ to the output
// directory and writes dossier.json with the vendored make.fun library.
// Local check:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Play locally: node serve.ts  ->  http://localhost:8080

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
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
  console.log('whiteout-ledger: dossier.json written, game/ and screenshots/ copied.');
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`whiteout-ledger: dossier refused: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
