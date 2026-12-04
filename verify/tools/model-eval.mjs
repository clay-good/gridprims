#!/usr/bin/env node
// The half of the agent evaluation that needs a model (agent/mcp-server, "Agent evaluation"). The model-free
// half, which gates releases, replays the call each request should produce; it cannot say whether an agent
// given only the words would find that call. This gives the words to a real agent, with this repository's MCP
// server and nothing else, and reads back what it actually called from a recorded stdio session.
//
//   node verify/tools/model-eval.mjs [--agent claude] [--only calc-mwh-mmbtu,...] [--record] [--note "..."]
//
// --record writes the tally to mcp/eval/model-runs.json. A run is advisory and never gates a release: it says
// how findable the surface is on the day it was run, with the agent that was used, and nothing more.
// Each case costs one agent session, so it is not part of `npm test`.

import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from '../../mcp/protocol.mjs';
import requests from '../../mcp/eval/requests.mjs';

const ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};
const AGENT = arg('agent', 'claude');
const ONLY = arg('only', '')?.split(',').filter(Boolean) ?? [];
const RECORD = process.argv.includes('--record');
const TIMEOUT_MS = Number(arg('timeout', '240000'));

// A request that names a file needs a folder handed to the server and a path written into the words; those
// four are left to the model-free half, which checks them with the fixtures in place. weather-split is left
// out for the same reason: its arguments carry 13 KB of meter and weather readings that the words do not,
// so no agent could supply them and scoring it would say nothing about the surface.
const WITHOUT_THE_DATA = new Set(['weather-split']);
const CASES = requests
  .filter((r) => !/\{fixture:|\{lines:/.test(JSON.stringify(r.arguments)) && !WITHOUT_THE_DATA.has(r.id))
  .filter((r) => ONLY.length === 0 || ONLY.includes(r.id));

const dir = mkdtempSync(join(tmpdir(), 'gridprims-model-eval-'));
const config = join(dir, 'mcp.json');
writeFileSync(config, JSON.stringify({
  mcpServers: { gridprims: { type: 'stdio', command: process.execPath, args: [join(ROOT, 'verify/tools/mcp-tee.mjs')], env: { MCP_TEE_LOG: '' } } },
}));

const get = (o, path) => path.split('.').reduce((x, k) => x?.[k], o);

/** Every gridprims tool call in a recorded session, oldest first. */
function callsIn(logPath) {
  if (!existsSync(logPath)) return [];
  return readFileSync(logPath, 'utf8').split('\n').filter(Boolean)
    .map((l) => { try { return JSON.parse(JSON.parse(l).l); } catch { return null; } })
    .filter((m) => m && m.method === 'tools/call')
    .map((m) => m.params);
}

/**
 * Whether the arguments an agent chose actually produce the values the request expects, and when they do
 * not, what the server said instead. A run that only prints "args" says an agent called the right tool and
 * got the wrong answer, which is the half of the result worth reading, and it was the half not printed.
 * @returns {Promise<{answered: boolean, why?: string}>}
 */
async function answers(request, args) {
  const server = createServer();
  const res = await server.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: request.tool, arguments: args, _meta: META } });
  if (res.result?.isError !== false) {
    const said = res.result?.content?.[0]?.text ?? res.error?.message ?? 'no result';
    return { answered: false, why: `refused: ${one(said)}` };
  }
  const wrong = Object.entries(request.expect)
    .map(([path, want]) => [path, want, get(res.result.structuredContent, path)])
    .filter(([, want, got]) => JSON.stringify(got) !== JSON.stringify(want));
  if (wrong.length === 0) return { answered: true };
  return { answered: false, why: wrong.map(([path, want, got]) => `${path} wanted ${JSON.stringify(want)}, got ${JSON.stringify(got)}`).join('; ') };
}

/** One line of a message, short enough to read in a run's output. */
const one = (text) => [...String(text).replace(/\s+/g, ' ')].slice(0, 160).join('');

const META = {
  'io.modelcontextprotocol/protocolVersion': '2026-07-28',
  'io.modelcontextprotocol/clientInfo': { name: 'gridprims-model-eval', version: '1' },
  'io.modelcontextprotocol/clientCapabilities': {},
};

const rows = [];
for (const r of CASES) {
  const logPath = join(dir, `${r.id}.jsonl`);
  writeFileSync(config, JSON.stringify({
    mcpServers: { gridprims: { type: 'stdio', command: process.execPath, args: [join(ROOT, 'verify/tools/mcp-tee.mjs')], env: { MCP_TEE_LOG: logPath } } },
  }));
  const out = spawnSync(AGENT, [
    '-p', `${r.request}\n\nUse only the gridprims MCP server. Answer in one line.`,
    '--mcp-config', config, '--strict-mcp-config',
    '--allowedTools', 'mcp__gridprims__gridprims_run,mcp__gridprims__gridprims_search,mcp__gridprims__gridprims_describe,mcp__gridprims__gridprims_query_data,mcp__gridprims__gridprims_analyze_file,mcp__gridprims__gridprims_prepare_report,ReadMcpResourceTool',
  ], { cwd: dir, timeout: TIMEOUT_MS, encoding: 'utf8' });

  const calls = callsIn(logPath);
  const chosen = calls.filter((c) => c.name === r.tool);
  const row = {
    id: r.id,
    family: r.family,
    calledTheTool: chosen.length > 0,
    tools: [...new Set(calls.map((c) => c.name))],
    answered: false,
    error: out.error ? String(out.error.message) : null,
  };
  for (const c of chosen) {
    const { answered, why } = await answers(r, c.arguments);
    row.why = why;
    row.sent = c.arguments;
    if (answered) { row.answered = true; row.why = undefined; row.sent = undefined; break; }
  }
  rows.push(row);
  process.stdout.write(`${row.answered ? 'ok  ' : row.calledTheTool ? 'args' : 'miss'} ${r.id}${row.tools.length ? ` (${row.tools.join(', ')})` : ''}${row.error ? ` [${row.error}]` : ''}\n`);
  // What it sent and what came back, so a miss can be read without re-running the case by hand.
  if (row.why) process.stdout.write(`       sent ${one(JSON.stringify(row.sent))}\n       ${row.why}\n`);
}

const passed = rows.filter((r) => r.answered).length;
const version = spawnSync(AGENT, ['--version'], { encoding: 'utf8' }).stdout?.trim() ?? AGENT;
process.stdout.write(`\n${passed}/${rows.length} answered with the values the request expects; ${rows.filter((r) => r.calledTheTool && !r.answered).length} called the right tool with arguments that did not.\n`);

if (RECORD) {
  const file = join(ROOT, 'mcp/eval/model-runs.json');
  const record = JSON.parse(readFileSync(file, 'utf8'));
  record.runs.unshift({
    agent: version,
    date: new Date().toISOString().slice(0, 10),
    passed,
    total: rows.length,
    calledTheRightTool: rows.filter((r) => r.calledTheTool).length,
    skipped: requests.length - rows.length,
    ...(arg('note', '') ? { note: arg('note', '') } : {}),
    misses: rows.filter((r) => !r.answered).map((r) => ({ id: r.id, tools: r.tools, calledTheTool: r.calledTheTool })),
  });
  writeFileSync(file, JSON.stringify(record, null, 2) + '\n');
  process.stdout.write(`recorded in ${file}\n`);
}
