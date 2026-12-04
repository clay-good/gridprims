## 1. Protocol

- [x] 1.1 Implement stdio framing, JSON-RPC dispatch, and stderr logging; verify a malformed line returns a parse error and the server keeps running
- [x] 1.2 Implement `2026-07-28` (`server/discover`, `_meta` version, `resultType`, `ttlMs`, `cacheScope`) and legacy `initialize`; verify recorded conformance pairs for all three versions
- [x] 1.3 Implement error `-32022` and `-32602` handling; verify the unknown-version scenario
- [x] 1.4 Implement progress, cancellation, and output pagination; verify the cancel and 35,040-row scenarios

## 2. Tools

- [x] 2.1 Generate the six meta-tool schemas and descriptions from manifests; verify the golden-surface file
- [x] 2.2 Wire `search`, `describe`, `run` to the shared core and ranker; verify every worked example matches the website core byte for byte
- [x] 2.3 Implement `analyze_file` with handles and receipts; verify the re-use scenario
- [x] 2.4 Implement `query_data` over the shard format; verify lookups match entity pages
- [x] 2.5 Implement `prepare_report`; verify no network request and a correct prefilled link

## 3. Security

- [x] 3.1 Implement `--allow-dir` with realpath checks, size caps, and refusals; verify traversal, symlink, device-file, and 201 MB fixtures
- [x] 3.2 Implement `source_text` quarantine; verify the injected-header scenario
- [x] 3.3 Add the sandboxed no-network test; verify it fails on a fixture tool that opens a socket
- [x] 3.4 Default logs without values or paths; verify stderr in a fixture run
- [x] 3.5 Record Node permission-model behavior (file reads, workers, network) on Node 24 and 26 in `docs/platform-apis.md`; verify the documented launch command works on both

## 4. Data commands

- [x] 4.1 Implement `get-data` with SHA-256 verification against the committed digest list, tested against a local fixture server (and the staging origin once one exists, since phase 0 has not yet deployed the public site); verify the tampered-file scenario and that a tampered remote digest list is ignored
- [x] 4.2 Implement `build-data` with a checksum diff report; verify a rebuild of one dataset matches the published snapshot

## 5. Setup and evaluation

- [x] 5.1 Write the client-snippet source, README section, developer page, and smoke test; verify each snippet launches the server
- [x] 5.2 Build the 40-request evaluation set with fixtures and its model-free CI checks; verify the automatic-part and model-run-advisory scenarios (the advisory half was empty until 2026-12-04, when verify/tools/model-eval.mjs was written: it gives each request's words to a real agent with this server and nothing else, reads back what the agent called from a session recorded by verify/tools/mcp-tee.mjs, and scores whether those arguments give the values the request expects. The Claude Code CLI 2.1.322 answered 27 of 30, with five requests left to the model-free half because the words cannot carry the file or the 13 KB of readings their arguments hold; mcp/eval/model-runs.json holds the tally and what missed. It found a real gap: gridprims_search indexed the tools and the glossary but nothing the server does without a tool, so a request for a scenario, a dataset, a file or a correction was answered with whichever calculator shared a word and the agent gave up. mcp/surface.mjs now exports CAPABILITIES, which the search index carries, and the scenario request lands)
