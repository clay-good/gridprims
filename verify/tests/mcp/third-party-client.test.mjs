// A handshake recorded from a client that is not ours (establish-platform-foundation 2.4). Every other
// conformance fixture in this repository is a script this repository wrote, so it can only prove the server
// agrees with our own reading of the protocol. These frames came off the wire from the Claude Code CLI
// 2.1.322 talking to mcp/server.mjs, unedited, and they are replayed here against the live server.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from '../../../mcp/protocol.mjs';
import { checkDef } from '../../lib/json-schema.mjs';
import { ROOT } from './mcp-helpers.mjs';

const RECORDED = JSON.parse(readFileSync(join(ROOT, 'verify/reference/mcp/handshake-claude-code.json'), 'utf8'));
const SCHEMA = JSON.parse(readFileSync(join(ROOT, 'verify/reference/mcp/schema-2026-07-28.json'), 'utf8'));
const META = 'io.modelcontextprotocol/';
const requestDef = { 'server/discover': 'DiscoverRequest', 'tools/list': 'ListToolsRequest', 'tools/call': 'CallToolRequest', 'resources/list': 'ListResourcesRequest', 'resources/read': 'ReadResourceRequest' };

/** The parts of an answer that do not move between builds; the rest is checked where it is built. */
function answered(response) {
  const res = response.result ?? {};
  const out = { resultType: res.resultType ?? null, isError: Boolean(res.isError) };
  const sc = res.structuredContent;
  if (sc && typeof sc === 'object') {
    if (sc.status !== undefined) out.status = sc.status;
    if (sc.errors?.length) out.errorFields = sc.errors.map((e) => e.field);
    if (sc.outputs) out.outputs = Object.fromEntries(Object.entries(sc.outputs).map(([k, v]) => [k, v.value]));
  }
  if (res.supportedVersions) out.supportedVersions = res.supportedVersions;
  return out;
}

test('every frame the client sent matches the published 2026-07-28 request schema', () => {
  for (const { request } of RECORDED.exchanges) {
    const def = requestDef[request.method];
    assert.ok(def, `no schema definition known for ${request.method}`);
    assert.deepEqual(checkDef(SCHEMA, def, request), [], `${request.method} from ${RECORDED.client.name}`);
  }
});

test('the client opens with server/discover and carries its version and capabilities on every request', () => {
  assert.equal(RECORDED.exchanges[0].request.method, 'server/discover', 'a modern client never sends initialize');
  assert.ok(RECORDED.exchanges.every((e) => e.request.method !== 'initialize'));
  for (const { request } of RECORDED.exchanges) {
    const meta = request.params?._meta ?? {};
    // The two keys the schema makes mandatory, and the ones the server refuses a request without.
    assert.equal(meta[`${META}protocolVersion`], '2026-07-28', request.method);
    assert.ok(meta[`${META}clientCapabilities`], `${request.method}: no client capabilities`);
    assert.equal(meta[`${META}clientInfo`].name, RECORDED.client.name);
  }
  // It also sends keys we had not scripted: an elicitation capability and a tasks extension. The server has
  // to carry on regardless, which is what the replay below proves.
  const caps = RECORDED.exchanges[0].request.params._meta[`${META}clientCapabilities`];
  assert.ok(caps.elicitation, 'the recorded client declares elicitation');
  assert.ok(caps.extensions?.[`${META}tasks`], 'the recorded client declares the tasks extension');
});

test('replaying the recorded frames gives the answers the client was given, or better', async () => {
  const server = createServer();
  for (const { request, answered: was } of RECORDED.exchanges) {
    const now = answered(await server.handle(request));
    // The fixture is what the client was told on 2026-12-03, and it is left that way. One answer has since
    // improved, by design and because of this recording: an invalid run now also names the input names the
    // caller invented. Everything else must still match frame for frame.
    const { errorFields: nowFields, ...nowRest } = now;
    const { errorFields: wasFields, ...wasRest } = was;
    assert.deepEqual(nowRest, wasRest, `${request.method} (id ${JSON.stringify(request.id)})`);
    if (wasFields) {
      assert.deepEqual(nowFields.slice(0, wasFields.length), wasFields, 'the fields it was told about are still named');
      const invented = Object.keys(request.params.arguments.inputs).filter((k) => !['value', 'from', 'to'].includes(k));
      assert.deepEqual(nowFields.slice(wasFields.length), invented.slice(0, 1), 'and the name it invented is named too');
    } else {
      assert.equal(nowFields, undefined, `${request.method} reports fields it did not before`);
    }
  }
});

test('the client\'s own mistake is recorded, and the answer names the inputs it got wrong', () => {
  // It guessed from_unit and to_unit first. The run it was given back named the two inputs it had missed,
  // and it recovered on the next call: the error messages are what a client steers by.
  const wrong = RECORDED.exchanges.find((e) => e.answered.status === 'invalid');
  assert.ok(wrong, 'the recorded session no longer contains the mistaken call');
  assert.deepEqual(wrong.answered.errorFields, ['from', 'to']);
  assert.deepEqual(Object.keys(wrong.request.params.arguments.inputs).sort(), ['from_unit', 'to_unit', 'value']);
  const right = RECORDED.exchanges.at(-1);
  assert.equal(right.answered.status, 'ok');
  assert.equal(right.answered.outputs.value, 40.95);
});
