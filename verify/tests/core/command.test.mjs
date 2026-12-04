import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCommandIndex, parseCommand, searchCommands } from '../../../core/contract/command.mjs';
import { validateManifest } from '../../../core/contract/manifest.mjs';
import { TOOLS, getTool } from '../../../core/tools/index.mjs';
import { sample } from '../helpers.mjs';

const index = buildCommandIndex(TOOLS, (id) => `/tools/${id.split('.').join('/')}/`);
const convert = getTool('calc.energy-units.convert').manifest;

test('"12 MWh to MMBtu" fills the converter', () => {
  assert.deepEqual(parseCommand('12 MWh to MMBtu', convert), { value: '12', from: 'MWh', to: 'MMBtu' });
  const [top] = searchCommands('12 MWh to MMBtu', index);
  assert.equal(top.id, 'calc.energy-units.convert');
  assert.deepEqual(top.values, { value: '12', from: 'MWh', to: 'MMBtu' });
});

test('phrasings, case, commas, spacing, and aliases', () => {
  const cases = {
    '1,000 cubic feet to btu': { value: '1000', from: 'ft3-natural-gas', to: 'Btu' },
    '12mwh in mmbtu': { value: '12', from: 'MWh', to: 'MMBtu' },
    '2 therms to kWh': { value: '2', from: 'therm', to: 'kWh' },
    '1 therm = kwh': { value: '1', from: 'therm', to: 'kWh' },
    '3 tons of coal to MWh': { value: '3', from: 'short-ton-coal', to: 'MWh' },
    '-5.5 GJ to megawatt-hours': { value: '-5.5', from: 'GJ', to: 'MWh' },
    'kWh to Btu': { from: 'kWh', to: 'Btu' },
  };
  for (const [q, want] of Object.entries(cases)) assert.deepEqual(parseCommand(q, convert), want, q);
});

test('Btu and MMBtu are never confused', () => {
  assert.equal(parseCommand('5 MMBtu to Btu', convert).from, 'MMBtu');
  assert.equal(parseCommand('5 Btu to MMBtu', convert).from, 'Btu');
});

test('a query that is not a command form still finds the tool by its words', () => {
  const [top] = searchCommands('energy converter', index);
  assert.equal(top.id, 'calc.energy-units.convert');
  assert.equal(top.values, null);
  assert.deepEqual(searchCommands('resource adequacy', index), []);
  assert.deepEqual(searchCommands('   ', index), []);
});

test('parsing never changes the manifest', () => {
  const before = JSON.stringify(convert);
  parseCommand('12 MWh to MMBtu', convert);
  assert.equal(JSON.stringify(convert), before);
});

test('a command form naming an undeclared input fails validation', () => {
  const m = { ...sample(), commandForms: ['{x} doubled', '{nope} things'] };
  assert.deepEqual(validateManifest(m), ['calc.sample.double: commandForms[1] names {nope}, which is not a number or enum input']);
});

test('a tool whose id names what was asked for outranks one that only shares a title word', async () => {
  const { TOOLS } = await import('../../../core/tools/index.mjs');
  const { toolPath } = await import('../../../site/ui/tool-page.mjs');
  const index = buildCommandIndex(TOOLS, toolPath, []);
  const first = (q) => searchCommands(q, index, 1)[0].id;
  // "Large-load minimum bill and exit fee" shares two title words, but this id names all three.
  assert.equal(first('minimum load screen'), 'interconnect.minimum-load.screen');
  assert.equal(first('pole attachment height'), 'lines.attachment-height.find');
  assert.equal(first('midspan clearance'), 'lines.midspan-clearance.check');
  assert.equal(first('interconnection process'), 'interconnect.process.route');
  // A query that fills a tool's inputs still outranks every word match.
  assert.equal(first('12 MWh to MMBtu'), 'calc.energy-units.convert');
});

test('a ZIP, a county, a utility, and a balancing authority each match (siting task 4.2)', () => {
  const places = [
    { kind: 'place', placeKind: 'county', title: 'Travis, TX', url: '/lookup/#state=TX&county=48453' },
    { kind: 'place', placeKind: 'utility', title: 'Austin Energy', url: '/utilities/1015/' },
    { kind: 'place', placeKind: 'balancing-authority', title: 'Electric Reliability Council of Texas', url: '/balancing-authorities/erco/' },
    { kind: 'place', placeKind: 'state', title: 'Texas', url: '/states/tx/' },
  ];
  const withPlaces = [...index, ...places];
  // A bare ZIP is never indexed; five digits are recognized and sent to the lookup.
  const [zip] = searchCommands('78701', withPlaces);
  assert.equal(zip.placeKind, 'zip');
  assert.equal(zip.url, '/lookup/#zip=78701');
  assert.equal(zip.title, 'ZIP 78701');
  // A leading zero survives, so a Massachusetts ZIP is not read as a number.
  assert.equal(searchCommands('02134', withPlaces)[0].url, '/lookup/#zip=02134');
  assert.equal(searchCommands('7870', withPlaces).some((r) => r.placeKind === 'zip'), false);
  assert.equal(searchCommands('travis', withPlaces)[0].url, '/lookup/#state=TX&county=48453');
  assert.equal(searchCommands('austin energy', withPlaces)[0].url, '/utilities/1015/');
  assert.equal(searchCommands('electric reliability council', withPlaces)[0].url, '/balancing-authorities/erco/');
  // A place entry carries no inputs and no command form, so it never claims a parsed value.
  assert.equal(searchCommands('texas', withPlaces)[0].values, null);
});

// Plain-English questions were decided by the words a question is built from rather than the words it is
// about: "how do I cite this" was won by a large-load calculator whose title repeats "how" and "this", and
// "which utilities sold power in Vermont, according to EIA" was won by whichever tool had "power" in its
// title, because one generic word in a title outscored two exact words a curated entry listed.
test('a question is ranked on the words it is about, not the words it is built from', () => {
  const entries = [
    { kind: 'page', id: 'cite', title: 'License and how to cite', words: ['license', 'and', 'how', 'to', 'cite', 'reuse'], inputs: [] },
    { kind: 'tool', id: 'load.how-big', title: 'How big is this large-load request?', words: ['how', 'big', 'is', 'this', 'large', 'load', 'request'], inputs: [] },
  ];
  assert.equal(searchCommands('how do I cite this', entries)[0].id, 'cite');
  // The question words still carry a query that is nothing else.
  assert.equal(searchCommands('how is this', entries)[0].id, 'load.how-big');
});

test('a word few entries carry decides the match ahead of one most of them carry', () => {
  // "power" is in two titles; "eia" and "utilities" are in one entry, which is the one that is wanted.
  const entries = [
    { kind: 'capability', id: 'dataset', title: 'Read rows from a public dataset', words: ['dataset', 'eia', 'utilities', 'sales', 'state'], inputs: [] },
    { kind: 'tool', id: 'backup.power', title: 'Backup power size', words: ['backup', 'power', 'size'], inputs: [] },
    { kind: 'tool', id: 'power.factor', title: 'Power factor correction', words: ['power', 'factor'], inputs: [] },
    { kind: 'term', id: 'power-factor', title: 'power factor', words: ['power', 'factor'], inputs: [] },
  ];
  assert.equal(searchCommands('Which utilities sold power in Vermont in 2025, according to EIA?', entries)[0].id, 'dataset');
  // A query that is only the common word still finds the entries that carry it.
  assert.deepEqual(searchCommands('power', entries).map((r) => r.id).sort(), ['backup.power', 'power-factor', 'power.factor']);
});

// An agent asked "Is there a tool to turn therms into kilowatt-hours?" and was given the glossary entry for
// kWh: a tool was indexed by its title, its purpose and its id, so the units its inputs offer — the words a
// visitor actually types — matched nothing. Found in a recorded run of the evaluation set (mcp/eval).
test('a tool is found by the units and options its inputs offer', () => {
  const [top] = searchCommands('turn therms into kilowatt-hours', index);
  assert.equal(top.id, 'calc.energy-units.convert');
  // Not only through the phrase a command form parses: this query fills nothing.
  assert.equal(top.values, null);
  const entry = index.find((e) => e.id === 'calc.energy-units.convert');
  for (const w of ['therm', 'mmbtu', 'kilowatt', 'hours']) assert.ok(entry.words.includes(w), `${w} is not indexed`);
  // Every enum option of every tool is reachable by the words it is named with.
  for (const { manifest: m } of TOOLS) {
    const indexed = new Set(index.find((e) => e.id === m.id).words);
    for (const i of m.inputs) for (const o of i.options ?? []) {
      const name = (o.unit ?? o.label ?? o.value).toLowerCase();
      const parts = name.split(/[^a-z0-9³²₂]+/).filter((w) => w.length > 1);
      if (parts.length > 0) assert.ok(parts.some((w) => indexed.has(w)), `${m.id}: ${name} is not indexed`);
    }
  }
});
