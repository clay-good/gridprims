// Every entity and the lookup through gridprims_query_data (public grid data
// task 7.0): 100 sampled answers, each checked against the page the site
// builds for the same entity from the same shards.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from '../../../mcp/protocol.mjs';
import { ROOT, modern } from './mcp-helpers.mjs';
import { plantPages } from '../../../site/entities/plants.mjs';
import { utilityPages } from '../../../site/entities/utilities.mjs';
import { regionPages } from '../../../site/entities/regions.mjs';
import { plantPage } from '../../../site/templates/plant.mjs';
import { utilityPage } from '../../../site/templates/utility.mjs';
import { statePage, subregionPage } from '../../../site/templates/region.mjs';
import { createI18n } from '../../../site/lib/i18n.mjs';
import strings from '../../../site/strings/en-US.mjs';

const i18n = createI18n(strings, 'en-US');
const dir = join(ROOT, 'data');
const plants = plantPages(dir);
const utilities = utilityPages(dir);
const regions = regionPages(dir, utilities.utilities);
const server = createServer();
const ask = async (entity, id) => (await server.handle(modern(1, 'tools/call', { name: 'gridprims_query_data', arguments: { entity, id: String(id) } }))).result;
const every = (list, n) => Array.from({ length: n }, (_, i) => list[Math.floor((i * list.length) / n)]);
const text = (h) => String(h).replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const whole = (x) => Math.round(x).toLocaleString('en-US');
const mw = (x) => x.toLocaleString('en-US', { maximumFractionDigits: 1 });

test('100 sampled entity answers match their pages', async () => {
  let checked = 0;
  for (const p of every(plants.plants, 40)) {
    const r = await ask('plant', p.id);
    assert.equal(r.isError, false, `plant ${p.id}`);
    const e = r.structuredContent.entity;
    const page = text(plantPage({ plant: p, sources: plants.sources, i18n }));
    assert.ok(page.includes(e.name) && page.includes(`${mw(e.nameplateMw)} MW`), `plant ${p.id} name and capacity`);
    if (e.netMwh !== null) assert.ok(page.includes(`${whole(e.netMwh)} MWh`), `plant ${p.id} net generation`);
    if (e.capacityFactor?.value != null) assert.ok(page.includes(`${(e.capacityFactor.value * 100).toFixed(1)}%`), `plant ${p.id} capacity factor`);
    assert.equal(r.structuredContent.url, `https://gridprims.com/plants/${p.id}/`);
    checked++;
  }
  for (const u of every(utilities.utilities.filter((x) => x.page), 30)) {
    const e = (await ask('utility', u.id)).structuredContent.entity;
    const page = text(utilityPage({ utility: u, sources: utilities.sources, i18n }));
    assert.ok(page.includes(`Customers in 2025 ${whole(e.customers)}`) && page.includes(`${whole(e.totalSales)} MWh`), `utility ${u.id}`);
    checked++;
  }
  for (const s of every(regions.states, 10)) {
    const e = (await ask('state', s.code)).structuredContent.entity;
    const page = text(statePage({ state: s, sources: regions.sources, i18n }));
    for (const v of Object.values(e.shares)) assert.ok(page.includes(whole(v)), `state ${s.code} share ${v}`);
    checked++;
  }
  for (const s of every(regions.subregions, 10)) {
    const e = (await ask('subregion', s.subregion)).structuredContent.entity;
    const page = text(subregionPage({ subregion: s, sources: regions.sources, i18n }));
    if (e.co2_rate_lb_mwh !== null) assert.ok(page.includes(`${whole(e.co2_rate_lb_mwh)} lb/MWh`), `subregion ${s.subregion}`);
    checked++;
  }
  // The lookup page runs the same core function on the device; its stored cases come from the publishers' files.
  const cases = JSON.parse(readFileSync(join(ROOT, 'verify/reference/lookup-cases.json'), 'utf8')).cases;
  for (const c of every(cases, 10)) {
    const e = (await ask('zip', c.zip)).structuredContent.entity;
    assert.deepEqual([...e.utilities, ...e.marketers].map((u) => u.id).sort((a, b) => a - b), c.utilities, `zip ${c.zip}`);
    assert.deepEqual([...e.subregions].sort(), c.subregions, `zip ${c.zip}`);
    checked++;
  }
  assert.equal(checked, 100);
});

test('entity answers name their sources and fail with a fix', async () => {
  const r = await ask('plant', 3470);
  assert.ok(r.structuredContent.sources.some((s) => s.id === 'eia-860' && s.version === '2026-10'));
  const none = await ask('utility', 'nope');
  assert.equal(none.isError, true);
  assert.match(none.content[0].text, /No utility page for id "nope"/);
  const noId = (await server.handle(modern(1, 'tools/call', { name: 'gridprims_query_data', arguments: { entity: 'plant' } }))).result;
  assert.match(noId.content[0].text, /With entity, give an id/);
  const neither = (await server.handle(modern(1, 'tools/call', { name: 'gridprims_query_data', arguments: {} }))).result;
  assert.match(neither.content[0].text, /Give a dataset id/);
});

// An agent asked which utilities sold power in Vermont, called entity "state", and answered from a summary
// that names no utility — three recorded runs of the evaluation set, the cause invisible until the harness
// printed the arguments. A state answer now says where the utilities of a state are, and the call it gives
// has to be one that works.
test('a state answer says where the utilities of that state are listed, and that call answers', async () => {
  const state = (await ask('state', 'VT')).structuredContent;
  assert.equal(state.entity.name, 'Vermont');
  const [pointer] = state.seeAlso;
  assert.match(pointer.what, /utilities that sold power in Vermont/);
  assert.match(pointer.call, /dataset "eia-861".*"state": "VT"/);
  // The call as written: dataset and filter read back out of the sentence, so the two cannot drift apart.
  const dataset = /dataset "([^"]+)"/.exec(pointer.call)[1];
  const [, field, value] = /\{ "(\w+)": "([^"]+)" \}/.exec(pointer.call);
  const rows = (await server.handle(modern(1, 'tools/call', { name: 'gridprims_query_data', arguments: { dataset, filter: { [field]: value }, limit: 5 } }))).result;
  assert.equal(rows.isError, false);
  const got = rows.structuredContent;
  assert.ok(got.matched > 0, 'the call the state answer gives matches no rows');
  for (const column of ['utility_name', 'tot_sales', 'tot_customers']) assert.ok(got.columns.some((c) => c.name === column), `${column} is not in the answer`);
  assert.ok(got.rows.every((r) => r.state === 'VT'));
  // The text a client reads is this object as JSON, and the entity is hundreds of fields long, so the
  // pointer has to come before it or an agent scanning the start of the answer never sees it.
  const text = (await ask('state', 'VT')).content[0].text;
  assert.ok(text.indexOf('seeAlso') < text.indexOf('"entity"'), 'the pointer comes after the entity');
  assert.ok(text.indexOf('seeAlso') < 200, `the pointer starts at character ${text.indexOf('seeAlso')}`);
  // A state that does not exist is still refused, and says what a state code looks like.
  const none = await ask('state', 'ZZ');
  assert.equal(none.isError, true);
  assert.match(none.content[0].text, /two-letter code/);
});

// A scenario's sources used to be made up out of the three dataset ids the model had loaded: each entry
// asserted EIA as the publisher and carried no as-of date, no retrieval date, and no attribution, so the one
// answer a licence most needs attributing was the one that named nothing. Every kind now reads the manifests
// the model itself read.
test('every entity names each dataset from that dataset\'s own manifest', { timeout: 180_000 }, async () => {
  const manifest = (id, version) => JSON.parse(readFileSync(join(dir, id, version, 'manifest.json'), 'utf8'));
  const asked = [
    ['plant', String(plants.plants[0].id)],
    ['utility', String(utilities.utilities.find((u) => u.page).id)],
    ['state', regions.states[0].code],
    ['subregion', regions.subregions[0].subregion],
    ['zip', '78701'],
    ['scenario', 'PACE'],
  ];
  let checked = 0;
  for (const [kind, id] of asked) {
    const r = await ask(kind, id);
    assert.equal(r.isError, false, `${kind} ${id}: ${r.content?.[0]?.text}`);
    const { sources } = r.structuredContent;
    assert.ok(sources.length > 0, `${kind} names no source`);
    for (const s of sources) {
      const m = manifest(s.id, s.version);
      assert.equal(s.publisher, m.publisher, `${kind} ${s.id}: publisher`);
      assert.equal(s.asOf, m.asOf, `${kind} ${s.id}: asOf`);
      assert.equal(s.retrieved, m.retrieved, `${kind} ${s.id}: retrieved`);
      assert.equal(s.attribution, m.attribution, `${kind} ${s.id}: attribution`);
      assert.ok(s.attribution, `${kind} ${s.id} carries no attribution, which its licence may require`);
      checked += 1;
    }
  }
  // Six kinds, and the scenario's three datasets among them.
  assert.ok(checked >= 10, `only ${checked} dataset citations were checked`);
});
