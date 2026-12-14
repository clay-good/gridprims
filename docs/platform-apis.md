# Platform APIs

What gridprims relies on from Node.js and the browser, and nothing else (`platform/zero-dependency`). The platform-API gate (`verify/gates/platform-apis.mjs`) reads the Node table: code may import only modules listed here as **Stable**.

## Runtime versions

| Runtime | Version |
|---|---|
| Node.js floor | 24.12.0 (`.node-version`, `package.json` engines) |
| Node.js lines CI tests | 24 (Maintenance LTS) and 26 (Active LTS from 2026-10-28) |
| Browsers | The first versions with `DecompressionStream('deflate-raw')`, module workers, and `Intl` IANA time zones: Chrome 80, Firefox 113, Safari 16.4 (the browser gates run current releases, so these minimums are not tested) |

## Node.js built-ins

| API | Introduced | Stability | Used for |
|---|---|---|---|
| `node:fs` | 0.x | Stable | Reading the repository in gates, pipeline, and the MCP server |
| `node:path` | 0.x | Stable | Path handling |
| `node:url` | 0.x | Stable | `fileURLToPath`, `pathToFileURL` |
| `node:crypto` | 0.x | Stable | SHA-256 checksums |
| `node:zlib` | 0.x | Stable | gzip and raw inflate (`.xlsx`); gzip and Brotli Parquet pages |
| `node:stream` | 0.x | Stable | `Readable.fromWeb`: streaming a large raw file (EAGLE-I's yearly CSVs) a line at a time in the pipeline; never in a browser |
| `node:zlib` `zstdDecompressSync` | 23.8 and 22.15 | Experimental | Zstandard Parquet pages (PUDL's files use Snappy, which `parsers/parquet.mjs` decodes itself); used only by the pipeline and tests, never in a browser |
| `node:test` | 18.0 (stable 20.0) | Stable | Test runner |
| `node:assert` | 0.x | Stable | Test assertions |
| `node:os` | 0.x | Stable | Temporary directories in tests and `npm run check` |
| `node:util` | 0.x | Stable | `parseArgs`, `isDeepStrictEqual` |
| `node:readline` | 0.x | Stable | MCP stdio framing |
| `node:child_process` | 0.x | Stable | Running `git` in the build, gates, and pipeline; launching the MCP server and browsers in tests |
| `node:http` | 0.x | Stable | The local static server for end-to-end tests |
| `node:sqlite` | 22.5 | Release candidate | Not required; listed so the gate refuses it |

Globals relied on: `fetch` (stable 21), `WebSocket` (stable 22.4), `Intl` with full ICU, `structuredClone`, `DecompressionStream`.

## Services used during development

None is called by a page or by the MCP server at runtime.

| Service | Use |
|---|---|
| The git host (GitHub) | Repository, CI runners, actions API |
| Locally installed browsers | End-to-end tests |
| Cloudflare | Hosting, deploys, the report endpoint, the watchdog handler |
| Two public research archives | Durable dataset deposits (`trust/data-continuity`) |
| A public code archive (Software Heritage) | The whole repository, once a year through Save Code Now (`trust/data-continuity`) |
| Public data publishers | Data fetched at build time |

## Node permission model with the MCP server

Measured 2026-10-31 with `node --permission --allow-fs-read=<clone>` (MCP task 3.5). The documented launch commands (`mcp/clients.mjs`) add the permission model as defense in depth. It is not the no-network guarantee; the sandboxed test in `verify/tests/mcp/security.test.mjs` is.

| Behavior under `--permission` | Node 24.12.0 | Node 26.12.1 |
|---|---|---|
| Read inside an allowed path | allowed | allowed |
| Read outside allowed paths | refused (`ERR_ACCESS_DENIED`) | refused (`ERR_ACCESS_DENIED`) |
| Open a network socket | **allowed**: the model does not cover the network on 24 | refused (`ERR_ACCESS_DENIED`); `--allow-net` exists to permit it |
| Start a worker thread | refused without `--allow-worker` | refused without `--allow-worker` |
| `--allow-fs-read=a,b` (comma list) | **not valid**: warns and allows neither path | **not valid**: same |
| `--allow-fs-read=a --allow-fs-read=b` | allows both | allows both |

The MCP server parses files on its main thread, so it needs no `--allow-worker`. The client snippets pass one `--allow-fs-read` per path; the smoke test in `verify/tests/mcp/clients.test.mjs` launches each one, and it is what caught the comma form failing.
