// Every meta-tool against arguments a caller should never send (agent/mcp-server). The contract harness
// (verify/tests/tools/contract-robustness.test.mjs) does this for the tools themselves, through runTool; it
// never reaches the layer above, where a path, a dataset name, a filter or a handle arrives from a model that
// guessed. The rule here is the same one the contract keeps: an answer, never a crash, and never a stack
// trace or a path from this machine handed back to the caller.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from '../../../mcp/protocol.mjs';
import { TOOL_SURFACE } from '../../../mcp/surface.mjs';
import { modern } from './mcp-helpers.mjs';

// Strings a model can produce when it is lost, plus the ones that have broken path checks elsewhere.
const HOSTILE = [
  '', ' ', '\0', 'a\0b', '../../etc/passwd', '/etc/passwd', '~/.ssh/id_rsa', 'C:\\Windows\\win.ini',
  '..', './.', 'NaN', 'Infinity', '-0', '1e400', 'null', 'undefined', '{}', '[]', '<script>alert(1)</script>',
  'x'.repeat(5000), '\u0000\u001b[31m', '🙂🙂🙂', '%2e%2e%2f%2e%2e%2f', 'file:///etc/passwd', '\n\r\t',
];
const TYPED = [null, undefined, 0, -1, 1e308, true, false, {}, [], [[1]], { a: { b: { c: 1 } } }, { __proto__: { polluted: true } }];

/** One argument object per hostile value, for each property the tool's schema names. */
function argumentSets(tool) {
  const props = Object.keys(tool.inputSchema.properties ?? {});
  const sets = [{}];
  for (const p of props) {
    for (const v of [...HOSTILE, ...TYPED]) sets.push({ [p]: v });
    // Every property at once, so a tool that validates only the first is still reached.
    sets.push(Object.fromEntries(props.map((q) => [q, 'x'.repeat(200)])));
  }
  return sets;
}

const META_PATHS = [/\/Users\//, /\/home\//, /\\Users\\/, /node_modules/, /at [A-Za-z$_][\w$.]*\s+\(/, /\.mjs:\d+:\d+/];

let runs = 0;
for (const tool of TOOL_SURFACE) {
  test(`${tool.name}: hostile arguments give an answer, not a crash`, async () => {
    const server = createServer();
    for (const args of argumentSets(tool)) {
      let res;
      try {
        res = await server.handle(modern(1, 'tools/call', { name: tool.name, arguments: args }));
      } catch (e) {
        assert.fail(`${tool.name} threw on ${JSON.stringify(args).slice(0, 120)}: ${e.message}`);
      }
      runs += 1;
      const where = `${tool.name} ${JSON.stringify(args).slice(0, 120)}`;
      assert.equal(res.jsonrpc, '2.0', where);
      // Either the protocol refused the shape, or the tool answered. Never both, never neither.
      assert.ok(res.error || res.result, where);
      if (res.error) {
        assert.equal(typeof res.error.message, 'string', where);
        assert.ok(res.error.message.length > 0, where);
        continue;
      }
      assert.equal(typeof res.result.isError, 'boolean', where);
      assert.ok(Array.isArray(res.result.content) && res.result.content.length > 0, `${where}: no content`);
      const text = JSON.stringify(res.result);
      // A refusal says what to do; it never hands back this machine's layout or a stack trace. The allowlist
      // message is the one place a folder is named, and only folders the operator chose at launch.
      if (!/Allowed folders:/.test(text)) {
        for (const re of META_PATHS) assert.ok(!re.test(text), `${where}: the answer carries ${re}`);
      }
      assert.ok(!/undefined|NaN|Infinity/.test(JSON.stringify(res.result.structuredContent ?? {}).replace(/"[^"]*(undefined|NaN|Infinity)[^"]*"/g, '""')), `${where}: a non-figure reached the structured result`);
    }
  });
}

test('a file read is refused without an allowlist, whatever the path looks like', async () => {
  const server = createServer();
  for (const path of ['/etc/passwd', '../../etc/passwd', 'package.json', '~/.ssh/id_rsa']) {
    const res = await server.handle(modern(1, 'tools/call', { name: 'gridprims_analyze_file', arguments: { path } }));
    assert.equal(res.result.isError, true, path);
    assert.match(res.result.content[0].text, /No folder is allowed|Give a file path/, path);
  }
});

test('the hostile arguments cover every meta-tool, not a handful', () => {
  assert.ok(TOOL_SURFACE.length >= 6, `only ${TOOL_SURFACE.length} meta-tools`);
  const total = TOOL_SURFACE.reduce((n, t) => n + argumentSets(t).length, 0);
  assert.ok(total > 400, `only ${total} argument sets`);
  assert.equal(runs, total, 'every set ran');
});

// With a folder allowed, the allowlist is the only thing between a guessed path and the disk. These are the
// escapes that matter: out through a relative path, out through a symlink, and in through a device.
test('an allowed folder does not become a way out of it', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gridprims-allow-'));
  writeFileSync(join(dir, 'ok.csv'), 'when,kwh\n2025-01-01T00:00:00,1\n');
  try { symlinkSync('/etc/passwd', join(dir, 'escape.csv')); } catch { /* a platform without symlinks */ }
  const server = createServer({ allowDirs: [realpathSync(dir)] });
  const read = (path) => server.handle(modern(1, 'tools/call', { name: 'gridprims_analyze_file', arguments: { path } }));

  for (const path of ['../../etc/passwd', '/etc/passwd', 'escape.csv', `${dir}/escape.csv`, '/dev/zero', '/dev/null', `${dir}/../`, 'ok.csv/../../../etc/passwd']) {
    const res = await read(path);
    assert.equal(res.result.isError, true, `${path} was not refused`);
    const text = res.result.content[0].text;
    assert.ok(!/root:|daemon:/.test(text), `${path}: the answer carries the file's contents`);
  }
  // A file that is really inside is not refused by the allowlist; what it then makes of the contents is the
  // reader's business, and this one is not a meter file.
  const good = await read('ok.csv');
  assert.ok(!/outside the allowed folders/.test(good.result.content[0].text), good.result.content[0].text);
});

// A model that has the right tool and the wrong idea about its arguments: inputs as something other than an
// object, keys that mean something to JavaScript, values nested past any depth a manifest describes.
test('gridprims_run survives inputs that are not inputs', async () => {
  const server = createServer();
  const shapes = [[], 'inputs', 0, null, true, [[1]], { __proto__: { polluted: true } }, { constructor: { prototype: { x: 1 } } },
    { value: { toString() { throw new Error('boom'); } } }, { value: [1, 2, 3] }, { value: { a: { b: { c: { d: 1 } } } } }];
  for (const inputs of shapes) {
    const res = await server.handle(modern(1, 'tools/call', { name: 'gridprims_run', arguments: { tool: 'calc.energy-units.convert', inputs } }));
    assert.ok(res.result, JSON.stringify(inputs));
    assert.equal(typeof res.result.isError, 'boolean', JSON.stringify(inputs));
    assert.ok(res.result.content[0].text.length > 0);
  }
  assert.equal({}.polluted, undefined, 'the prototype was not polluted');
});
