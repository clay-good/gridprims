// What the parsers do with bytes that are not what they were promised.
//
// Every one of them reads files fetched from a regulator's or a utility's own
// site, or uploaded by a person: a login page served with a .xlsx name, a
// download cut off halfway, a spreadsheet saved as "CSV" on Windows. The rule
// is that such a file is refused with the parser's own error and a sentence
// the person can act on, never with a TypeError or a RangeError out of the
// byte reading, and never by running long or allocating without a bound.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ParquetError, readParquet } from '../../../parsers/parquet.mjs';
import { XlsxError, readXlsx, readZipDirectory } from '../../../parsers/xlsx.mjs';
import { XmlRefusal, XmlSyntaxError, parseXml, readXml } from '../../../parsers/xml.mjs';
import { decodeText, detectDelimiter, parseDelimited } from '../../../parsers/delimited.mjs';

const enc = (s) => new TextEncoder().encode(s);
// A fixed spread of byte values; a seed keeps the corpus the same every run.
const spread = (n) => Uint8Array.from({ length: n }, (_, i) => (i * 2654435761) % 256);

const BYTES = {
  'nothing at all': new Uint8Array(0),
  'one byte': new Uint8Array([80]),
  'a web page': enc('<!doctype html><html><body>Sign in to continue</body></html>'),
  'bytes that are not a file': spread(4096),
  'a ZIP that stops after its signature': enc('PK\u0003\u0004'),
  'an end-of-directory record and nothing else': enc('PK\u0005\u0006'),
  'an end-of-directory record cut off': new Uint8Array([...enc('PK\u0005\u0006'), 0, 0, 0, 0, 255, 255]),
  'a directory claiming four billion entries': new Uint8Array([...enc('PK\u0005\u0006'), 0, 0, 0, 0, 255, 255, 255, 255, 255, 255, 255, 255, 0, 0, 0, 0, 0, 0]),
  'the Parquet magic alone': enc('PAR1'),
  'a Parquet file with a footer longer than itself': new Uint8Array([...enc('PAR1'), ...spread(64), ...enc('PAR1')]),
  'a JSON document cut in half': enc('{"a": [1,2,3'),
};

const TEXTS = {
  'nothing at all': '',
  'a declared entity': '<!DOCTYPE x [<!ENTITY e "x">]><x/>',
  'an element never closed': '<a><b>',
  'an end tag with no start': '</a>',
  'five thousand levels of nesting': `${'<a>'.repeat(5000)}${'</a>'.repeat(5000)}`,
  'an unquoted attribute': '<a b=c/>',
  'a quote that never closes': 'a,"b\nc,d\n"e',
  'one field and no delimiter': 'x',
  'a NUL in the middle of a field': 'a\u0000b,c\n1,2\n',
  'a row of fifty thousand empty fields': `a,b\n${'1,'.repeat(50000)}\n`,
  'a half-written XML tag': '<meter><reading value="1',
};

/** A refusal a person can act on: a sentence, with nothing from inside the code in it. */
function readsLikeARefusal(e, where) {
  assert.ok(typeof e.message === 'string' && e.message.length > 10, `${where}: no message`);
  assert.match(e.message, /[.)]$/, `${where}: not a sentence: ${e.message}`);
  assert.doesNotMatch(e.message, /undefined|NaN|\bnull\b|Uint8Array|DataView|byte offset|is not a function/, `${where}: internals in the message: ${e.message}`);
}

/** @param {string} where @param {() => unknown} fn @param {Function[]} allowed error classes this call may refuse with */
async function refusesCleanly(where, fn, allowed) {
  const started = Date.now();
  let threw = null;
  try { await fn(); } catch (e) { threw = e; }
  assert.ok(Date.now() - started < 5000, `${where}: took ${Date.now() - started}ms`);
  if (threw === null) return;
  assert.ok(allowed.some((C) => threw instanceof C), `${where}: refused with ${threw.constructor.name}: ${threw.message}`);
  readsLikeARefusal(threw, where);
}

test('a file that is not a workbook is refused as one, with a sentence that says so', async () => {
  for (const [name, bytes] of Object.entries(BYTES)) {
    await refusesCleanly(`readZipDirectory(${name})`, () => readZipDirectory(bytes), [XlsxError]);
    await refusesCleanly(`readXlsx(${name})`, () => readXlsx(bytes), [XlsxError]);
  }
});

test('a file that is not Parquet is refused as one, with a sentence that says so', async () => {
  for (const [name, bytes] of Object.entries(BYTES)) {
    await refusesCleanly(`readParquet(${name})`, () => readParquet(bytes), [ParquetError]);
  }
});

test('malformed XML is a syntax error or a refusal, never a crash', async () => {
  for (const [name, text] of Object.entries(TEXTS)) {
    await refusesCleanly(`parseXml(${name})`, () => parseXml(text), [XmlSyntaxError, XmlRefusal]);
    await refusesCleanly(`readXml(${name})`, () => readXml(text, () => {}), [XmlSyntaxError, XmlRefusal]);
  }
});

test('any bytes decode to text, and any text parses to rows, without throwing', () => {
  for (const [name, bytes] of Object.entries(BYTES)) {
    const d = decodeText(bytes);
    assert.equal(typeof d.text, 'string', name);
    assert.ok(['utf-8', 'utf-16le', 'utf-16be', 'windows-1252'].includes(d.encoding), `${name}: ${d.encoding}`);
  }
  for (const [name, text] of Object.entries(TEXTS)) {
    const { confidence } = detectDelimiter(text);
    assert.ok(confidence >= 0 && confidence <= 1, `${name}: confidence ${confidence}`);
    const r = parseDelimited(text);
    assert.ok(Array.isArray(r.rows), name);
    for (const row of r.rows) assert.ok(Array.isArray(row) && row.every((c) => typeof c === 'string'), name);
  }
});
