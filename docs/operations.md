# Operations

What runs on a schedule, what each run needs, and what happens when it does not have it. Every job is a Node script in this repository; the only actions are GitHub's own, pinned by commit SHA (`platform/automation`). Nothing here is required to build the site or run the tools: `npm test && npm run build` needs no credential at all.

## Scheduled runs

| Workflow | When (UTC) | What it does | Needs | Without it |
|---|---|---|---|---|
| `refresh-data` | daily, 09:17 | Checks every watched dataset, refreshes what changed, runs the gates and, when data changed, the unit tests on the result before publishing (a failure keeps the previous version live), deposits each new version to the research archive, records the run | `ZENODO_TOKEN` | The version still ships and is marked "archive pending"; the next run retries |
| `link-check` | Tuesdays, 07:23 | Checks every outbound link in manifests, guides, and citations | — | |
| `rule-watch` | Mondays, 08:19 | Rechecks the rules and dockets the screens cite | — | |
| `go95-watch` | Thursdays, 07:31 | Watches the interconnection rule the DER screens read | — | |
| `canary` | Wednesdays, 05:41 | Deposits to the primary archive's sandbox and reads the code archive's save requests, so a changed interface is found before a real deposit is due | `ZENODO_SANDBOX_TOKEN`, `ZENODO_SANDBOX_RECORD` (variable) | The canary records "no sandbox token" and the run fails, which is the point: the interface is then unwatched |
| `value-log` | 1st of the month, 06:07 | Appends the month's value-log entry | — | |
| `restore-test` | 3 January, 04:29 | Rebuilds a deposited dataset version from the archive alone and checks every file against the digests this site publishes | `ZENODO_TOKEN` | Nothing to restore from; the run reports it and fails |
| `archive-annual` | 10 January, 04:47 | Asks the code archive to take the repository, checks the primary archive is current, and publishes what still needs a person | — (the code archive's save endpoint documents no token) | |
| `browser` | daily, 07:41, and on every pull request | The browser gates in Chrome and Firefox | — | |
| `safari` | Thursdays, 06:53 | The parser suite in Safari | — | |
| `heartbeat` | started by the Worker's nightly watchdog (03:29) | Records that the watchdog ran. The watchdog itself re-enables workflows the host disabled for inactivity, so a stale row means it stopped | The Worker secrets `GITHUB_ACTIONS_TOKEN` and `GITHUB_REPO` | The watchdog cannot start it, and the row goes stale |

Two more run on events rather than a clock: `ci` on every push to `main` and every pull request, and `release` when a `v*` tag is pushed, which builds the MCP archive, a SHA256SUMS of it and every deployed file, and the SBOM. Neither needs a credential beyond the token GitHub gives the run.

Each workflow declares its interval and a staleness threshold in `pipeline/workflows.mjs` — three times the interval, never under 48 hours. The data ledger shows every row's last success and says when one has stalled, so a schedule that silently stopped is visible on the site rather than only in the host's interface.

## Deploying

Production deploys are done by hand from a clone, with Wrangler (Cloudflare's own CLI, never a dependency here) logged in to the account:

```sh
npm run check                 # the gates, on a fresh build of this tree
npx wrangler@latest deploy    # builds the site (wrangler.jsonc runs node site/build.mjs), then uploads dist/
npx wrangler@latest rollback  # back to the previous version if the live site is wrong
```

The site runs on the Workers Free plan, which takes at most 20,000 files per Worker version. The deployable file-count gate (`verify/gates/file-count.mjs`) fails `npm run check` above that. To stay under it, the build ships only each dataset's current version. An earlier version keeps its manifest and diff; a request for any other file of it gets a 302 to `raw.githubusercontent.com` at the commit `dist/data/archived.json` records. So deploy from a clean tree whose commits are pushed: an earlier version with uncommitted changes ships whole, and a redirect to an unpushed commit finds nothing.

`deploy.yml` is the scripted path, started by hand and defaulting to the staging Worker and origin:

```sh
gh workflow run deploy.yml -f worker=gridprims-staging -f base_url=https://staging.gridprims.com
```

It builds, runs the gates, uploads only the files whose content changed (`pipeline/deploy.mjs`), then checks the live origin (`pipeline/smoke.mjs`): every route template and a fixed 200-page entity sample, each one's status, security headers, bytes against the digest of the file the build wrote, that nothing it loads comes from another origin, and that every source stamp agrees with the registry the same origin serves. On any failure it rolls the Worker back to the version deployed before it and fails the run.

It needs `CLOUDFLARE_API_TOKEN` (no expiry date, scoped to the one Worker; the deploy refuses a credential that expires, so Wrangler's login token will not do), `CLOUDFLARE_ACCOUNT_ID`, and `CF_D1_ID` for the problem-report database. None of these is set in the repository yet, so the workflow cannot deploy until they are.

## Credentials

Set each as a repository secret, except `ZENODO_SANDBOX_RECORD`, which is a variable (a record id, not a secret). None may have an expiry date: `platform/automation` forbids expiring credentials, and the deploy checks its own token before it uploads anything. No workflow uses the pull-request target trigger, so nothing a fork sends can reach any of them.
