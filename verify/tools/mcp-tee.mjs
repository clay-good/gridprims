#!/usr/bin/env node
// Runs mcp/server.mjs and writes every stdio line to a log, so a session with a real client can be read
// afterwards (agent/mcp-server, "Agent evaluation"). Stands between the client and the server and changes
// nothing: each line goes on unaltered, and a copy is appended to MCP_TEE_LOG as {"dir":"in"|"out","l":...}.
//
//   MCP_TEE_LOG=/tmp/session.jsonl node verify/tools/mcp-tee.mjs [--allow-dir <folder>]...
//
// Point a client's stdio server at this instead of mcp/server.mjs. Nothing here is part of `npm test`.

import { spawn } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const log = process.env.MCP_TEE_LOG;
if (!log) {
  process.stderr.write('MCP_TEE_LOG must name the file to write the session to.\n');
  process.exit(2);
}
const server = join(dirname(dirname(dirname(fileURLToPath(import.meta.url)))), 'mcp/server.mjs');
const child = spawn(process.execPath, [server, ...process.argv.slice(2)], { stdio: ['pipe', 'pipe', 'inherit'] });

const note = (dir, chunk) => {
  const lines = String(chunk).split('\n').filter(Boolean);
  if (lines.length) appendFileSync(log, lines.map((l) => JSON.stringify({ dir, l }) + '\n').join(''));
};
process.stdin.on('data', (c) => { note('in', c); child.stdin.write(c); });
process.stdin.on('end', () => child.stdin.end());
child.stdout.on('data', (c) => { note('out', c); process.stdout.write(c); });
child.on('exit', (code) => process.exit(code ?? 0));
