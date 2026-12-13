// Keeps the scorecard's independent rerun (add-tariff-conformance-suite 3.5) on the URDB snapshot in force. When
// a refresh brings a new snapshot, this runs verify/tools/scorecard-rerun.py on it, which prices the scorecard's
// rate list from the raw rows and shares no code with the engine, rewrites the committed rerun, and updates its
// row in docs/reference-artifacts.md (snapshot and SHA-256), which the dependency gate checks; the unit tests then
// compare every published bill with it to the cent. With the same snapshot it does nothing.
//   node verify/tools/scorecard-rerun-current.mjs [root]

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadScorecard, rateList } from '../../pipeline/lib/scorecard-files.mjs';
import { ROOT } from '../../pipeline/run.mjs';

const root = process.argv[2] ?? ROOT;
const version = JSON.parse(readFileSync(join(root, 'data/urdb/current.json'), 'utf8')).version;
const snapshot = join(root, 'data/urdb', version, 'rates.csv.gz');
const sha = createHash('sha256').update(readFileSync(snapshot)).digest('hex');
const out = join(root, 'verify/reference/scorecard/urdb-rerun.json');
if (JSON.parse(readFileSync(out, 'utf8')).source.sha256 === sha) {
  console.log(`ok   scorecard rerun already reads urdb ${version}`);
} else {
  const dir = mkdtempSync(join(tmpdir(), 'gridprims-rerun-'));
  try {
    const rates = join(dir, 'rates.json');
    writeFileSync(rates, JSON.stringify(rateList(loadScorecard(root).card), null, 2) + '\n');
    const rerun = execFileSync('python3', ['-I', join(root, 'verify/tools/scorecard-rerun.py'), snapshot, rates], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    writeFileSync(out, rerun);
    const doc = join(root, 'docs/reference-artifacts.md');
    const lines = readFileSync(doc, 'utf8').split('\n');
    const i = lines.findIndex((l) => l.startsWith('| `verify/reference/scorecard/urdb-rerun.json` |'));
    if (i < 0) throw new Error('docs/reference-artifacts.md has no row for verify/reference/scorecard/urdb-rerun.json');
    const fileSha = createHash('sha256').update(rerun).digest('hex');
    lines[i] = `| \`verify/reference/scorecard/urdb-rerun.json\` | gridprims: each scorecard URDB bill recomputed by \`verify/tools/scorecard-rerun.py\` from the raw rows of the URDB ${version} snapshot (\`data/urdb/${version}/rates.csv.gz\`, its SHA-256 recorded inside) with the Python 3 standard library in Decimal, sharing no code with gridprims' engine | CC BY 4.0 (gridprims; URDB is CC0) | ${version} | ${fileSha} |`;
    writeFileSync(doc, lines.join('\n'));
    console.log(`ok   scorecard rerun redone on urdb ${version}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
