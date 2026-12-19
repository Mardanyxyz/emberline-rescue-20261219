// Emberline Rescue — hand-in program (Node 22, standard library only).
// Copies this repository's game/ and screenshots/ to /output (MAKEFUN_OUTPUT_DIR
// stands in outside the grader) and writes /output/dossier.json with the kit's
// vendored buildDossier, so the dossier the judge reads is byte-for-byte the
// one the sealed gate rebuilds. Deterministic: same inputs, same bytes.
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, DossierError, GAME_PATH_MAX_BYTES, INDEX_HTML_MAX_BYTES, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps: dossier text 160 KiB, at most 4 screenshots of 256 KiB,
// game/ at most 993 entries and 48 MiB, paths at most 1000 UTF-8 bytes.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log(`emberline-rescue: dossier.json written (${dossier.length} bytes)`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`emberline-rescue: dossier refused: ${err.message}`);
  console.error(`caps: text<=${caps.text_max_bytes} shots<=${DOSSIER_MAX_IMAGES}x${DOSSIER_MAX_BYTES}B index<=${INDEX_HTML_MAX_BYTES}B path<=${GAME_PATH_MAX_BYTES}B`);
  process.exitCode = 1;
}
