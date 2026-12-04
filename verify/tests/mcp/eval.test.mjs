// The model-free half of the agent evaluation (MCP task 5.2): every expected
// tool exists, its arguments validate against the tool's schema, and replaying
// the call reproduces the recorded key values. This part gates releases; a
// model run is advisory and recorded in mcp/eval/model-runs.json.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import requests, { FAMILIES, asked, meets } from '../../../mcp/eval/requests.mjs';
import { TOOL_SURFACE } from '../../../mcp/surface.mjs';
import { checkArguments, createServer } from '../../../mcp/protocol.mjs';
import { TOOLS } from '../../../core/tools/index.mjs';
import { DIR } from '../../fixtures/intake/make.mjs';
import { ROOT, modern } from './mcp-helpers.mjs';

const get = (o, path) => path.split('.').reduce((x, k) => x?.[k], o);
const LINES = join(ROOT, 'verify/fixtures/lines');
const withFixtures = (args) => JSON.parse(JSON.stringify(args).replace(/\{fixture:([^}]+)\}/g, (_, f) => join(realpathSync(DIR), f)).replace(/\{lines:([^}]+)\}/g, (_, f) => join(realpathSync(LINES), f)));

test('every tool family that exists has at least one request', () => {
  const families = new Set(requests.map((r) => r.family));
  for (const f of FAMILIES) assert.ok(families.has(f), `no request for the ${f} family`);
  for (const { manifest } of TOOLS) assert.ok(requests.some((r) => r.arguments.tool === manifest.id), `no request runs ${manifest.id}`);
});

for (const r of requests) {
  test(`eval ${r.id}: the tool exists, its arguments validate, and replay gives the recorded values`, async () => {
    const tool = TOOL_SURFACE.find((t) => t.name === r.tool);
    assert.ok(tool, `${r.tool} is not a tool`);
    const args = withFixtures(r.arguments);
    assert.equal(checkArguments(tool.inputSchema, args), null);
    const res = await createServer({ allowDirs: [realpathSync(DIR), realpathSync(LINES)] }).handle(modern(1, 'tools/call', { name: r.tool, arguments: args }));
    assert.equal(res.result.isError, false, res.result.content[0].text);
    for (const [path, want] of Object.entries(r.expect)) {
      const got = get(res.result.structuredContent, path);
      assert.ok(meets(want, got), `${path}: wanted ${asked(want)}, got ${JSON.stringify(got)}`);
    }
  });
}

test('the model-run record is well formed (empty means none has been run, which never blocks a release)', () => {
  const { runs } = JSON.parse(readFileSync(join(ROOT, 'mcp/eval/model-runs.json'), 'utf8'));
  for (const run of runs) for (const k of ['agent', 'date', 'passed', 'total']) assert.ok(k in run, k);
});

// What the server can do that is not a tool had no way of being found: gridprims_search indexes the tools and
// the glossary, so a request for a scenario, a dataset or a correction was answered with whichever calculator
// shared a word. Found by running the set through a real agent, which searched and then gave up.
const searchIds = async (query) => {
  const res = await createServer().handle(modern(1, 'tools/call', { name: 'gridprims_search', arguments: { query } }));
  return res.result.structuredContent.results.map((r) => `${r.kind}:${r.id}`);
};

test('a request for something this server does without a tool finds the capability that does it', async () => {
  const wanted = [
    ['If PacifiCorp East had retired unit 1 at its Naughton coal plant, what would have replaced it?', 'capability:scenario'],
    ['Which utilities sold power in Vermont in 2025, according to EIA?', 'capability:dataset'],
    ['The coal conversion looks low to me. Can you file that?', 'capability:report'],
    ['Read my meter file and tell me what is in it.', 'capability:file'],
  ];
  for (const [query, id] of wanted) {
    const ids = (await searchIds(query)).slice(0, 3);
    assert.ok(ids.includes(id), `${query}\n  got ${ids.join(', ')}`);
  }
});

// A question a page answers was answered with whichever calculator shared a word: "how do I cite this"
// returned a large-load screen, and "privacy policy" returned nothing at all. The server now carries the same
// page catalog the site's command bar does.
test('a question a page answers finds that page, with the address it is published at', async () => {
  const wanted = [
    ['how do I cite this', '/license/'],
    ['privacy policy', '/privacy/'],
    ['what are the known limits', '/limits/'],
    ['how is this checked', '/methods/'],
    ['how do I get my meter data', '/learn/get-your-data/'],
  ];
  for (const [query, path] of wanted) {
    const res = await createServer().handle(modern(1, 'tools/call', { name: 'gridprims_search', arguments: { query } }));
    const [top] = res.result.structuredContent.results;
    assert.equal(top?.kind, 'page', `${query}: ${top?.kind}:${top?.title}`);
    assert.equal(top.url, `https://gridprims.com${path}`, query);
  }
});

test('a capability result says which tool runs it and how, and a tool query is unaffected', async () => {
  const res = await createServer().handle(modern(1, 'tools/call', { name: 'gridprims_search', arguments: { query: 'retire a coal unit' } }));
  const cap = res.result.structuredContent.results.find((r) => r.kind === 'capability');
  assert.equal(cap.tool, 'gridprims_query_data');
  assert.match(cap.how, /entity "scenario"/);
  // The query that fills a tool's inputs still puts that tool first, with the values it parsed.
  const ids = await searchIds('12 MWh to MMBtu');
  assert.equal(ids[0], 'tool:calc.energy-units.convert');
});

// A request that asks an agent for a sentence of its own was scored by character equality, so
// report-prepare could only pass if the agent echoed "The coal conversion looks low." exactly. An
// expectation may now be a pattern, for prose only; every other expectation is still exact.
test('an expectation is exact, except for prose, which may be a pattern', () => {
  assert.equal(meets('40.95', '40.95'), true);
  assert.equal(meets('40.95', '40.96'), false);
  assert.equal(meets(2, 2), true);
  assert.equal(meets(2, '2'), false, 'a string is not the number it looks like');
  assert.equal(meets({ match: 'coal' }, 'The coal conversion looks low to me.'), true);
  assert.equal(meets({ match: 'coal' }, 'This gas figure looks low.'), false);
  assert.equal(meets({ match: 'coal' }, undefined), false, 'a missing value matches nothing');
  assert.equal(meets({ match: 'coal' }, 42), false, 'a pattern never matches a non-string');
  // A pattern is only ever asked for where the request asks the agent to write the words.
  const patterned = requests.filter((r) => Object.values(r.expect).some((w) => w && typeof w === 'object' && 'match' in w));
  assert.deepEqual(patterned.map((r) => r.id), ['report-prepare']);
  assert.match(asked({ match: 'coal' }), /something matching/);
});
