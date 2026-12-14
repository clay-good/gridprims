# verify

Gates, tests, golden vectors, and stored reference outputs.

| Path | What |
|---|---|
| `check.mjs` | Runs every repository gate (`npm run check`) |
| `gates/` | One module per gate that `check.mjs` runs, from dependencies and platform APIs to the deployable file count (at most 20,000 files, the Workers Free plan's cap) |
| `lib/` | Own implementations, each listed in docs/own-implementations.md: file walk, worked-example runner, browser driver, static and Worker servers, contrast math, ZIP writer, and test helpers |
| `browser/` | Suites that run inside a page in each engine |
| `serve.mjs` | Serve `dist/` locally (`npm run serve`) |
| `run-tests.mjs` | Runs `node --test` for `npm test`, and fails the run when any test was cancelled rather than finished |
| `node-floor.mjs` | Fails when Node is older than `.node-version`; most workflows run it before any other step |
| `prebuild.mjs` | Builds the site once for `npm test` and prints its folder, which the tests share (`lib/shared-site.mjs`) |
| `tests/` | `node:test` suites (`npm test`), mirroring the folders they test |
| `tools/` | Scripts run by hand or by a workflow: fixture and reference-output generators, cross-checks, and the MCP agent evaluation (`model-eval.mjs`) |
| `reference/` | Stored third-party reference outputs and schemas, each listed in docs/reference-artifacts.md |
| `fixtures/` | Committed fixture data so tests run offline |

## Browsers

`lib/browser.mjs` finds Chrome and Firefox in the usual install paths and skips
whatever is missing, so `npm test` is green on a machine with neither. A skip is
a stated condition, not a pass: the Chrome-only checks (print emulation, the
reference-profile budgets, the JavaScript-off list) prove nothing until Chrome
runs them.

`GRIDPRIMS_CHROME` and `GRIDPRIMS_FIREFOX` name an executable to use instead of
the search. Point `GRIDPRIMS_CHROME` at a `chrome-headless-shell` where a full
Chrome is not installed or will not start headless; the driver speaks the
DevTools Protocol, which the shell serves in full.

```sh
GRIDPRIMS_CHROME=/path/to/chrome-headless-shell npm run test:browser
```

Safari runs only the parser suite, and only with `GRIDPRIMS_SAFARI_TESTS=1` on a
Mac with Allow Remote Automation turned on.

Run one file at a time where the machine is small: the suite launches a browser
per file, and a file the runner cancels takes its coverage with it.

```sh
node verify/run-tests.mjs verify/tests/browser/a11y.test.mjs  # builds its own site when run alone
```
