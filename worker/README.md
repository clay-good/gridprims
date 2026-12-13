# worker

The one Cloudflare Worker (foundation design D4, D9, D15).

| Path | What |
|---|---|
| `index.mjs` | Serves `dist/` through the static-asset binding with security headers; missing pages get `404.html` with status 404; `/data/<id>/latest/<file>` redirects to the current version, and answers 404 unless the file part is a plain data-file path and `current.json` reads as a version; a file of an earlier version, which does not ship, redirects to `raw.githubusercontent.com/clay-good/gridprims/<commit>/` at the commit `data/archived.json` records for it |
| `reports.mjs` | `POST /api/reports` (schema, honeypot, proof of work, rate limit, D1 insert) and the nightly retention cleanup; a failed insert answers 503 saying the report was not filed, and a limiter that is down does not silence reports |
| `watchdog.mjs` | The nightly watchdog: re-enables workflows GitHub disabled for inactivity, starts any whose published health is stale, and dispatches the heartbeat workflow |
| `schema.sql` | The D1 table for reports |
| `headers.mjs` | The Content Security Policy and security headers, shared with the smoke test |

A JSON asset of ours that comes back as something else — a host answering 200 with its own page while a deploy is in flight — leaves the request answered with the 404 page and these headers, rather than ending it as a server error. A redirect this Worker sends goes to a path on this site, or, for an earlier data version's file, to that fixed repository address with a recorded commit and a checked file path, and never carries back anything else the request asked for: `verify/tests/site/worker-robustness.test.mjs` holds both.

The CSP allows only our own origin, plus the inline theme script by its SHA-256 hash, computed from the same constant the pages embed. No cookie is ever set. Deployed by `wrangler deploy`, which `wrangler.jsonc` makes build the site first, with a nightly cron (03:29 UTC) for report retention and the watchdog. The watchdog needs two Worker secrets: `GITHUB_ACTIONS_TOKEN` (fine-grained, this repository only, Actions read and write, no expiry) and `GITHUB_REPO`.

## Deploying

The one Worker is `gridprims`. `wrangler.jsonc` carries everything about it: the module, the assets in `dist/`, the reports database, the report rate limiter, and the nightly schedule. Wrangler is the host's own CLI and never a dependency here.

| Step | Command or place |
|---|---|
| From a workstation | `wrangler deploy` (it runs `node site/build.mjs` first) |
| When a commit lands on `main` | Cloudflare's Workers Builds, connected to the repository in the dashboard once: Workers → gridprims → Settings → Builds. Build command `node site/build.mjs`, deploy command `npx wrangler deploy` |
| The reports database | `gridprims-reports`, created once; its schema is `schema.sql`, applied with `wrangler d1 execute gridprims-reports --remote --file=worker/schema.sql` |
| The two watchdog secrets | `wrangler secret put GITHUB_ACTIONS_TOKEN` and `wrangler secret put GITHUB_REPO` |

`dist/.assetsignore`, written by the build, keeps `_csp-hashes.json` and `_manifest.json` from being served; the host reads `_redirects` itself.
