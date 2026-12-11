// PRETOKEN — a token launch radar that shows its arithmetic.
// Node 22, standard library only, no network, deterministic bytes.
//
// Reads the sealed snapshot (/input/snapshot.json, or --input), measures
// mcap/TVL multiples from the snapshot's own live tokens, values every
// watchlist protocol and every strict no-token protocol below the floor,
// then writes /output/board.json, /output/data.js, dashboard/, screenshots/
// and finally dossier.json with the kit's vendored library.
//
// Locally:  MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildAll, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const arg = (name: string, fallback: string): string => {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && process.argv[at + 1]) return process.argv[at + 1]!;
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  return eq ? eq.slice(name.length + 3) : fallback;
};

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`pretoken: no snapshot at ${inputFile} — pass --input <snapshot.json>\n`);
  process.exit(2);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');
const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const { rows, data } = buildAll(snapshot);
const issue = boardIssue(rows, snapshot);
if (issue) { process.stderr.write(`pretoken: refusing to write a board the gate rejects: ${issue}\n`); process.exit(1); }

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), `${JSON.stringify({ model: data.version, as_of: data.as_of, rows })}\n`);
// One script, no fetch: the page works from a file:// URL on a plane.
writeFileSync(join(out, 'data.js'), `window.RADAR=${JSON.stringify(data)};\n`);

function copyDir(name: string): string[] {
  const from = join(here, name);
  if (!existsSync(from)) return [];
  mkdirSync(join(out, name), { recursive: true });
  const done: string[] = [];
  for (const f of readdirSync(from).sort()) {
    if (f.startsWith('.') || !statSync(join(from, f)).isFile()) continue;
    copyFileSync(join(from, f), join(out, name, f)); done.push(f);
  }
  return done;
}
const page = copyDir('dashboard'), shots = copyDir('screenshots');
if (shots.length < 3) { process.stderr.write(`pretoken: screenshots/ holds ${shots.length}, the gate wants 3\n`); process.exit(1); }

// Last, because the scorer rebuilds it from /output and compares bytes.
writeFileSync(join(out, 'dossier.json'), buildDossier(out, {
  text_max_bytes: 65536, screenshots: { max: 4, max_bytes: 524288 },
  dashboard: { max_files: 400, max_bytes: 4194304 },
}));
const early = rows.filter((r) => r.tier === 'early').length;
process.stdout.write(
  `pretoken ${data.version}: ${data.scanned} scanned, ${data.watchlist} watchlist covered, ` +
  `${rows.length} ranked (${early} early below the floor), ${data.global.n} live peers at ` +
  `${data.global.median}x median mcap/TVL\n` +
  `pretoken: board.json, data.js, dashboard/ (${page.length} files), screenshots/ (${shots.length}), dossier.json -> ${out}\n`);
