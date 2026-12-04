// Runs `node --test` and fails the run when a test was cancelled.
//
// A cancelled test is one the runner stopped before it reached an assertion:
// its file is reported under "failing tests", but it is counted as cancelled,
// not failed, and a run whose only trouble is cancellation can still leave
// `node --test` exiting 0. On a loaded machine the build-heavy files have been
// cancelled that way, which quietly removes a whole file's coverage from a
// green run. Cancellation is a result nobody can act on, so it fails here.
//
// Skipped tests are left alone: the browser suite skips every Chrome test
// where Chrome is not installed, which is a stated condition, not a loss.

import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/**
 * What a `node --test` run cancelled, read from its output.
 * @param {string} output everything the runner wrote to stdout
 * @returns {{ cancelled: number, files: string[] }} the count the summary
 * gives, and the test files named under "failing tests"
 */
export function cancellations(output) {
  const counts = [...output.matchAll(/^ℹ cancelled (\d+)$/gm)].map((m) => Number(m[1]));
  const files = [...new Set([...output.matchAll(/^✖ (\S+\.test\.mjs)/gm)].map((m) => m[1]))];
  return { cancelled: counts.reduce((a, b) => a + b, 0), files };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const child = spawn(process.execPath, ['--test', '--test-force-exit', ...process.argv.slice(2)], { stdio: ['inherit', 'pipe', 'inherit'] });
  let output = '';
  child.stdout.on('data', (chunk) => { output += chunk; process.stdout.write(chunk); });
  // `close`, not `exit`, and an exit code rather than process.exit: a write to
  // a pipe is not finished when it returns, and exiting on the spot loses it.
  child.on('close', (code, signal) => {
    const { cancelled, files } = cancellations(output);
    if (cancelled > 0) {
      process.stderr.write(`\n${cancelled} test${cancelled === 1 ? ' was' : 's were'} cancelled, so this run proved less than it looks like it did.\n`);
      if (files.length > 0) process.stderr.write(`Named under failing tests: ${files.join(', ')}\n`);
      process.stderr.write('Run the file on its own to see it through, or give the machine room.\n');
      process.exitCode = 1;
      return;
    }
    process.exitCode = signal ? 1 : (code ?? 1);
  });
}
