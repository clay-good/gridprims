# mcp

The local-only gridprims MCP server for developers' AI agents (`openspec/changes/add-local-mcp-server`). It runs the same `core/` modules as the website, over stdio, and never opens a network connection.

```sh
node mcp/server.mjs                          # tools only, no file access
node mcp/server.mjs --allow-dir ~/meter-data # let it read files in one folder (repeatable)
```

The documented client commands add Node's permission model (`--permission` with one `--allow-fs-read` per path) as defense in depth; see `docs/platform-apis.md` for what it does and does not block on Node 24 and 26.

```sh
```

| Path | What |
|---|---|
| `server.mjs` | stdio entry: one JSON-RPC message per line on stdout, logs on stderr, exits when stdin closes |
| `protocol.mjs` | Dual-era dispatch: MCP `2026-07-28` (`server/discover`, `_meta` versions, `resultType`, `ttlMs`, `cacheScope`) and legacy `initialize` for `2025-11-25` and `2025-06-18`; error `-32022` for other versions |
| `surface.mjs` | The six meta-tools, their JSON Schema 2020-12 schemas, and annotations |
| `handlers.mjs` | What each tool does, through the shared core |
| `handles.mjs` | In-memory file handles with a 60-minute idle expiry |
| `lines.mjs` | Lines standards files and pole lists: kind-tagged handles, inline lists, and file text moved to `source_text` |
| `files.mjs` | The `--allow-dir` allowlist: realpath checks, symlink escapes, regular files only, 200,000,000-byte cap |
| `clients.mjs` | Setup snippets for Claude Code, Claude Desktop, VS Code, and Cursor; the README and the developer page are generated from it, and a smoke test launches each one |
| `eval/requests.mjs` | The agent evaluation set; CI checks its model-free half |
| `eval/model-runs.json` | What a real agent actually did with the set, run by run. Advisory: it never gates a release |
| `golden-surface.json` | The pinned tool surface; any change fails CI until this file changes with it |

| Tool | State |
|---|---|
| `gridprims_search`, `gridprims_describe`, `gridprims_run`, `gridprims_prepare_report` | Working; `gridprims_search` ranks the tools, the glossary, the server's own capabilities that have no tool, and the site's pages, so a question answered by a page ("how do I cite this") returns that page and its address; `gridprims_run` takes lines handles or `rules[]` and `attachments[]` lists, and a pole-list handle gives one answer per pole |
| `gridprims_analyze_file` | Working: CSV, Excel, and Green Button files inside `--allow-dir` folders, held in memory under handles for 60 idle minutes; receipt choices (zone, stamps, quantity) re-read from memory; intervals paged 1,000 rows at a time; a lines standards file or pole list is told apart by its header row and gets a `lines-standards` or `lines-pole-list` handle; file text only in `source_text` |
| `gridprims_query_data` | Answers that no datasets are built yet |

Resources: `gridprims://limits` (every tool's validation level and limits), `gridprims://datasets` (the dataset catalog), `gridprims://ledger` (whether each dataset is current), and `gridprims://conformance` (the latest bill test vector release run through the bill engine on your machine, each result with the bill tools' validation level).

## Running the set through an agent

The half CI checks replays the call each request should produce, which says nothing about whether an agent
given only the words would find it. `verify/tools/model-eval.mjs` gives the words to a real agent with this
server and nothing else, reads back what it called from a recorded stdio session, and scores whether those
arguments produce the values the request expects:

```
node verify/tools/model-eval.mjs --record --note "what changed since the last run"
```

Each request costs one agent session, so it is not part of `npm test`. `verify/tools/mcp-tee.mjs` is the
recorder it uses, and is useful on its own for watching what any client sends. A missed case prints the
arguments the agent sent and every expectation that did not hold, so it can be read without re-running it by
hand.

One miss is standing, and it is not a gap in the surface. `data-vermont` asks which utilities sold power in
Vermont; the agent looks up the state entity, which summarises customers, ownership shares and prices and
names no utility, and answers from that rather than following the `seeAlso` pointer to the call that lists
them. The pointer is first in the answer and the test runs it, so what remains is the agent deciding one
call is enough.

An expected value is compared exactly, except where the request asks the agent for words of its own: there
the expectation is `{ match: '<regular expression>' }`. Only `report-prepare` has one, and a test holds that
line.
