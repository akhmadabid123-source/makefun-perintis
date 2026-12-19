// main.ts — hand-in program for Perintis: Antar Obat Sebelum Gelap
// (Node 22, standard library
// only). Copies game/ and screenshots/ from beside this file to the
// output directory (/output in the grader, MAKEFUN_OUTPUT_DIR outside
// it) and writes dossier.json with buildDossier from
// vendor/makefun-game.ts, the kit's copy unchanged. Deterministic:
// sorted paths, bytes copied verbatim, no timestamps, so two runs
// write identical output.
import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier, DossierError, type DossierCaps } from "./vendor/makefun-game.ts";

const here = fileURLToPath(new URL(".", import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

function copyTreeSorted(from: string, to: string): number {
  mkdirSync(to, { recursive: true });
  let count = 0;
  for (const entry of readdirSync(from, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name.startsWith(".")) continue;
    const src = join(from, entry.name);
    const dst = join(to, entry.name);
    if (entry.isDirectory()) count += copyTreeSorted(src, dst);
    else if (entry.isFile()) { cpSync(src, dst); count++; }
  }
  return count;
}

const gameFiles = copyTreeSorted(join(here, "game"), join(out, "game"));
const shotFiles = existsSync(join(here, "screenshots"))
  ? copyTreeSorted(join(here, "screenshots"), join(out, "screenshots"))
  : 0;

// The scorer's caps for this bounty: at most 4 screenshots of 256 KiB,
// game/ within 993 entries and 48 MiB, paths within 1,000 bytes.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, "dossier.json"), dossier);
  console.log(
    "Perintis: handed in " + gameFiles + " game files, " + shotFiles +
    " screenshots, dossier.json (" + Buffer.byteLength(String(dossier)) + " bytes)",
  );
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error("Perintis: no dossier.json written: " + err.message);
  process.exitCode = 1;
}
