// Token Launch Radar v2 — the program (Node 22, standard library only).
//
// Reads the sealed snapshot (/input/snapshot.json in the grader, or --input <file|dir>
// locally), fits the value curve and launch-odds models in lib/model.ts, and writes:
//   board.json    the ranked board, expected value first
//   data.js       the same dataset in the form the dashboard renders
//   dashboard/    the static page (board, detail, filters, model evidence)
//   screenshots/  board, detail and filtered captures of that page
//   dossier.json  written last with the vendored library, byte for byte as the scorer
//                 rebuilds it from the output directory
//
// Everything is deterministic — folds hash by slug, the bootstrap is seeded — so the
// grader's two runs write identical bytes. No network is touched at any point.
//
// Local run:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../token-radar-01-kit/input/snapshot.json

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));

// The gate's caps, mirrored so a bad output fails here instead of at the scorer.
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const DASHBOARD_CAPS = { max_files: 400, max_bytes: 4_194_304 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** Read `--name value` or `--name=value` from argv, else the fallback. */
function option(name: string, fallback: string): string {
  const args = process.argv.slice(2);
  const at = args.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < args.length) return args[at + 1]!;
  const joined = args.find((a) => a.startsWith(`--${name}=`));
  return joined === undefined ? fallback : joined.slice(name.length + 3);
}

const inputArg = option('input', '/input');
const snapshotPath = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(snapshotPath)) {
  process.stderr.write(`token launch radar: no snapshot at ${snapshotPath} — pass --input <snapshot.json|directory>\n`);
  process.exit(2);
}
const outDir = option('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(snapshotPath, 'utf8'));
const { board, radar } = buildRadar(snapshot);
const issue = boardIssue(board, snapshot);
if (issue !== null) {
  process.stderr.write(`token launch radar: refusing to write a board the gate rejects: ${issue}\n`);
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(outDir, 'data.js'), dataScript(radar));

/** Copy a directory's regular files across, skipping dotfiles; returns the names copied. */
function copyDirectory(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from).sort()) {
    if (name.startsWith('.')) continue;
    const source = join(from, name);
    if (!statSync(source).isFile()) continue;
    copyFileSync(source, join(to, name));
    copied.push(name);
  }
  return copied;
}

const pageFiles = copyDirectory(join(repoRoot, 'dashboard'), join(outDir, 'dashboard'));
const shots = copyDirectory(join(repoRoot, 'screenshots'), join(outDir, 'screenshots'));
if (shots.length < 3) {
  process.stderr.write(`token launch radar: screenshots/ holds ${shots.length}; the entry needs 3 (board, detail, filtered)\n`);
  process.exit(1);
}
for (const name of shots) {
  if (!IMAGE_NAME.test(name)) {
    process.stderr.write(`token launch radar: screenshots/${name} is not a name the dossier accepts\n`);
    process.exit(1);
  }
}

// Last, because the scorer rebuilds it from this directory and compares bytes.
writeFileSync(
  join(outDir, 'dossier.json'),
  buildDossier(outDir, { text_max_bytes: TEXT_MAX_BYTES, screenshots: SCREENSHOT_CAPS, dashboard: DASHBOARD_CAPS }),
);

const a = radar.accounting;
const v = radar.value_model;
const o = radar.odds_model;
process.stdout.write(
  `token launch radar: ${a.universe} protocols accounted for — ${a.records_token} record a token ` +
    `(${a.calibration_with_mcap} calibrate the value curve), ${a.pre_token} pre-token, ${a.ranked} ranked ` +
    `(${a.ranked_watchlist} watchlist, ${a.ranked_early} early)\n` +
    `token launch radar: value curve log10(mcap) = ${v.intercept} + ${v.slope}.log10(TVL), ` +
    `held-out median error ${v.cv.median_abs_log10} log10 (v1 baseline ${v.baseline_cv.median_abs_log10}), ` +
    `walk-forward ${v.walk_forward.median_abs_log10}; launch odds CV AUC ${o.cv_auc}, Brier ${o.cv_brier}\n` +
    `token launch radar: wrote board.json (${board.length} rows), data.js, dashboard/ (${pageFiles.length} files), ` +
    `screenshots/ (${shots.length} images), dossier.json into ${outDir}\n`,
);
