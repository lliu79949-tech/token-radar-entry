// Token Launch Radar — entrypoint (Node 22, standard library only).
//
// Reads the sealed DefiLlama snapshot (/input/snapshot.json, or --input <file|dir>), ranks
// the pre-token protocols with the comp-multiple model in lib/model.ts, and writes:
//   /output/board.json     the ranked board the gate checks
//   /output/data.js        the same board, for the static dashboard
//   /output/dashboard/     the page (index.html, app.css, app.js — no network)
//   /output/screenshots/   board, detail, filtered and method views
//   /output/dossier.json   buildDossier output, written last, byte-stable across runs
// Locally: mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../kits/token-radar-01/token-radar-01-kit/input/snapshot.json

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  return eq === undefined ? fallback : eq.slice(name.length + 3);
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`token-radar: no snapshot at ${inputFile} — pass --input <snapshot.json|dir>\n`);
  process.exit(2);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const radar = buildRadar(snapshot);
const issue = boardIssue(radar.rows, snapshot);
if (issue !== null) {
  process.stderr.write(`token-radar: board would fail the gate: ${issue}\n`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
// board.json carries the gate fields plus the model audit trail for every row.
writeFileSync(join(out, 'board.json'), `${JSON.stringify({
  as_of: snapshot.as_of,
  model: 'implied = TVL x category comp multiple (median mcap/TVL of traded peers, shrunk to global) x momentum x tenure x breadth x (1 - risk/420)',
  rows: radar.rows,
})}\n`);
writeFileSync(join(out, 'data.js'), dataScript(radar));

function copyFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from).sort()) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name));
    copied.push(name);
  }
  return copied;
}

const page = copyFiles(join(here, 'dashboard'), join(out, 'dashboard'));
const shots = copyFiles(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < 3 || shots.length > 4) {
  process.stderr.write(`token-radar: screenshots/ holds ${shots.length} images, the gate takes 3-4\n`);
  process.exit(1);
}

writeFileSync(join(out, 'dossier.json'), buildDossier(out, {
  text_max_bytes: 65_536,
  screenshots: { max: 4, max_bytes: 524_288 },
  dashboard: { max_files: 400, max_bytes: 4_194_304 },
}));

const m = radar.meta;
process.stdout.write(
  `token-radar: ${m.protocols} protocols, watchlist ${m.watchlist_covered}/${m.watchlist} covered, ` +
  `${m.board_rows} board rows (${m.early_rows} early finds), total implied $${Number(m.total_implied).toLocaleString('en-US')}\n` +
  `token-radar: wrote board.json, data.js, dashboard (${page.length} files), screenshots (${shots.length}), dossier.json to ${out}\n`,
);
