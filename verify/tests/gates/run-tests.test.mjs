// The test runner's own guard: a cancelled test fails the run (verify/run-tests.mjs).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../../../pipeline/run.mjs';
import { cancellations } from '../../run-tests.mjs';
import { tempDir } from '../../lib/temp.mjs';

// Recorded from a run on this machine where three build-heavy files were
// stopped before they reached an assertion. Every count reads clean — fail 0 —
// and `node --test` exited 0, which is the hole this guard closes.
const CANCELLED_RUN = `✖ verify/tests/pipeline/release.test.mjs (196719.64ms)
✖ verify/tests/site/build.test.mjs (195149.7155ms)
✖ verify/tests/site/sitemaps.test.mjs (126583.726833ms)
ℹ tests 1439
ℹ suites 0
ℹ pass 1435
ℹ fail 0
ℹ cancelled 3
ℹ skipped 1
ℹ todo 0
`;

const CLEAN_RUN = `✔ a tool answers (1.2ms)
ℹ tests 1453
ℹ pass 1452
ℹ fail 0
ℹ cancelled 0
ℹ skipped 1
`;

// Inside a test process node sets NODE_TEST_CONTEXT, and a runner that
// inherits it reports to its parent instead of to stdout. These runs are their
// own, so the variable goes.
const { NODE_TEST_CONTEXT: _ignored, ...ENV } = process.env;

const run = (dir, file) => {
  try {
    return { code: 0, out: execFileSync(process.execPath, [join(ROOT, 'verify/run-tests.mjs'), file], { cwd: dir, env: ENV, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) };
  } catch (e) {
    return { code: e.status, out: `${e.stdout ?? ''}${e.stderr ?? ''}` };
  }
};

test('a cancelled test is read out of the run, with the files that were named', () => {
  assert.deepEqual(cancellations(CANCELLED_RUN), {
    cancelled: 3,
    files: ['verify/tests/pipeline/release.test.mjs', 'verify/tests/site/build.test.mjs', 'verify/tests/site/sitemaps.test.mjs'],
  });
  assert.deepEqual(cancellations(CLEAN_RUN), { cancelled: 0, files: [] });
  assert.equal(cancellations('').cancelled, 0);
});

test('the runner passes a green file and fails a red one, exit code and all', () => {
  const dir = tempDir('gridprims-runner-');
  writeFileSync(join(dir, 'green.test.mjs'), "import { test } from 'node:test';\ntest('passes', () => {});\n");
  writeFileSync(join(dir, 'red.test.mjs'), "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\ntest('fails', () => assert.equal(1, 2));\n");
  const green = run(dir, 'green.test.mjs');
  assert.equal(green.code, 0, green.out);
  assert.match(green.out, /passes/);
  const red = run(dir, 'red.test.mjs');
  assert.notEqual(red.code, 0);
  assert.doesNotMatch(red.out, /were cancelled/);
});
