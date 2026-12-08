# verify

Gates, tests, golden vectors, and stored reference outputs.

| Path | What |
|---|---|
| `check.mjs` | Runs every repository gate (`npm run check`) |
| `gates/` | Dependency, platform-API, own-implementations, deployable file-count, served-imports (every import in the deploy root resolves there), manifests, style (tokens and contrast), literal-copy, result-version, claims, and sentence-grade gates |
| `lib/` | Own implementations: file walk, worked-example runner, browser driver, static server, contrast math, ZIP writer for fixtures |
| `browser/` | Suites that run inside a page in each engine |
| `serve.mjs` | Serve `dist/` locally (`npm run serve`) |
| `run-tests.mjs` | Runs `node --test` for `npm test`, and fails the run when any test was cancelled rather than finished |
| `prebuild.mjs` | Builds the site once for `npm test` and prints its folder, which the tests share (`lib/shared-site.mjs`) |
| `tests/` | `node:test` suites (`npm test`), mirroring the folders they test |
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

Run one file at a time where the machine is small: the suite launches a browser
per file, and a file the runner cancels takes its coverage with it.
