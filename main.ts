// main.ts — hand-in program for "Don't Blink — 144 Rooms, 1 Flashlight, 0 Exits".
//
// The game is the game/ folder beside this file: plain static files a desktop
// browser loads offline (index.html, one stylesheet, ES modules under src/, no
// library, no network request, every sound synthesized with WebAudio). This
// program copies game/ and screenshots/ to the output directory — /output in the
// grader's container, or MAKEFUN_OUTPUT_DIR locally — and writes dossier.json
// with the vendored make.fun library under the scorer's caps.
//
// Local run:
//   mkdir -p /tmp/horror-out && MAKEFUN_OUTPUT_DIR=/tmp/horror-out node main.ts
// Play locally:
//   node serve.ts   then open http://localhost:8080

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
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

// The scorer's caps, mirrored so a local run refuses exactly what the scorer
// would: dossier text, at most 4 screenshots of at most 256 KiB each, and the
// game/ tree bounds that keep /output inside its 1000-entry limit.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  const shots = readdirSync(join(out, 'screenshots')).sort();
  console.log(`dossier.json written (${dossier.length} bytes)`);
  for (const shot of shots) {
    console.log(`  screenshots/${shot}: ${statSync(join(out, 'screenshots', shot)).size} bytes`);
  }
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at its first refusal; name the likely culprits so the
  // local run is where the problem gets fixed, not the submission.
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  const shotsDir = join(out, 'screenshots');
  if (existsSync(shotsDir)) {
    for (const shot of readdirSync(shotsDir).sort()) {
      const bytes = statSync(join(shotsDir, shot)).size;
      if (bytes > caps.screenshots!.max_bytes!) {
        console.error(`  screenshots/${shot} is ${bytes} bytes (max ${caps.screenshots!.max_bytes})`);
      }
    }
  }
  process.exitCode = 1;
}
