// Sections, stable URLs, the 404, and the pseudo-locale (site-experience
// tasks 1.1, 1.2, 1.3, 2.2), Node side.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkUrls, pagesOf } from '../../gates/urls.mjs';
import { redirectFor, redirectsFile } from '../../../site/lib/redirects.mjs';
import { pseudoLocalize } from '../../../site/lib/i18n.mjs';
import { suggest } from '../../../site/pages/not-found.js';
import { sharedSite } from '../../lib/shared-site.mjs';
import { TRUST_PAGES } from '../../../site/templates/layout.mjs';
import { SECTIONS } from '../../../site/ui/sections.mjs';
import { searchCommands } from '../../../core/contract/command.mjs';
import { INDEX_LIMIT, checkIndexSize, indexSize } from '../../gates/index-size.mjs';

const out = await sharedSite();
const page = (p) => readFileSync(join(out, p, 'index.html'), 'utf8');

test('the rail carries the wordmark, what the site answers, and the theme control, and no section tabs', () => {
  for (const p of ['/', '/files/', '/data/eia-861/', '/tools/calc/energy-units/convert/', '/learn/get-your-data/']) {
    const html = page(p);
    const rail = html.slice(html.indexOf('<header class="rail"'), html.indexOf('</header>'));
    assert.match(rail, /class="wordmark"[^>]*>gridprims</, p);
    assert.match(rail, /class="rail-what">Where new load or generation can connect, how much, and how long\.</, p);
    assert.match(rail, /data-theme-toggle/, p);
    // Breadth is reached through the search bar and the footer's All tools card; the rail holds neither.
    for (const s of ['Bills', 'Carbon', 'Learn']) assert.doesNotMatch(rail, new RegExp(`>${s}</a>`), `${p} still tabs ${s}`);
    assert.equal((rail.match(/<li>/g) ?? []).length, 0, `${p} rail holds no links`);
  }
});

test('section pages list only what exists, never "coming soon"', () => {
  assert.match(page('/grid/'), /href="\/tools\/calc\/energy-units\/convert\/">Energy unit converter</);
  assert.match(page('/bills/'), /href="\/files\/">Read your meter file</);
  assert.match(page('/data/'), /href="\/data\/eia-861\/">Annual Electric Power Industry Report/);
  assert.match(page('/carbon/'), /href="\/tools\/carbon\/load-shift\/estimate\/">Cleanest hours and load shifting</);
  for (const p of pagesOf(out)) assert.doesNotMatch(page(p), /coming soon/i, p);
});

test('the URL record: a renamed utility without a redirect fails; with an id rule it passes', () => {
  const published = ['/', '/utility/14328-oncor/'];
  const pages = ['/', '/utility/14328-oncor-electric-delivery/'];
  assert.match(checkUrls({ pages, published: [...published, pages[1]], rules: [] })[0], /\/utility\/14328-oncor\/ was published and now neither resolves nor redirects/);
  const rules = [{ from: '/utility/14328-:slug/', to: '/utility/14328-oncor-electric-delivery/' }];
  assert.deepEqual(checkUrls({ pages, published: [...published, pages[1]], rules }), []);
  assert.equal(redirectFor('/utility/14328-txu/', rules).to, '/utility/14328-oncor-electric-delivery/');
  assert.equal(redirectsFile(rules), '/utility/14328-:slug/ /utility/14328-oncor-electric-delivery/ 301\n');
});

test('the redirect budget fails at 1,501 rules, naming the count and the largest groups', () => {
  const rules = Array.from({ length: 1501 }, (_, i) => ({ from: `/plant/${i}-:slug/`, to: `/plant/${i}-x/` }));
  const errors = checkUrls({ pages: rules.map((r) => r.to), published: rules.map((r) => r.to), rules });
  assert.match(errors.join('\n'), /1501 redirect rules, over the budget of 1500; largest groups: \/plant\/ 1501/);
});

test('a new page not yet recorded is named', () => {
  assert.match(checkUrls({ pages: ['/', '/new/'], published: ['/'], rules: [] })[0], /1 new pages are not in data\/curated\/published-urls\.json \(\/new\/\)/);
});

test('404 suggestions are computed from the path on the device, best match first', async () => {
  const index = JSON.parse(readFileSync(join(out, 'command-index.json'), 'utf8'));
  assert.equal(suggest('/tools/calc/energy-unit/conver/', index)[0].id, 'calc.energy-units.convert');
  assert.deepEqual(suggest('/zzzz/', index), []);
  // A number in a path is an id, not a word: 404 is not a near miss for utility 4604.
  assert.deepEqual(suggest('/404.html', index), []);
  // A broken escape in a mistyped link still gets suggestions instead of throwing.
  assert.equal(suggest('/tools/calc/energy-unit/conver/%E0%A4%A', index)[0].id, 'calc.energy-units.convert');
  const html = readFileSync(join(out, '404.html'), 'utf8');
  assert.match(html, /<h2>Sections<\/h2>/, 'without script it lists the sections');
  assert.match(html, /<h2>Every tool<\/h2>[\s\S]*Energy unit converter/);
});

test('pseudo-locale: accented, about 35% longer, placeholders kept', () => {
  const s = 'Your peak was {kw} kW on {when}.';
  const p = pseudoLocalize(s);
  assert.match(p, /\{kw\}.*\{when\}/);
  assert.match(p, /Yöür péák/);
  assert.ok(p.length >= s.length * 1.3, `${p.length} vs ${s.length}`);
});

test('a removed plant page passes the URL record through the moved map, and a map pointing nowhere fails', () => {
  const published = ['/', '/plants/1/', '/states/tx/'];
  assert.match(checkUrls({ pages: ['/', '/states/tx/'], published, rules: [] })[0], /\/plants\/1\/ was published and now neither resolves nor redirects/);
  assert.deepEqual(checkUrls({ pages: ['/', '/states/tx/'], published, rules: [], moved: { 1: '/states/tx/' } }), []);
  assert.match(checkUrls({ pages: ['/'], published, rules: [], moved: { 1: '/states/tx/' } }).join('\n'), /\/plants\/1\/ redirects to \/states\/tx\/, which is not a page/);
});

// The one search bar could not find the site it is on: "privacy", "changelog" and "corrections" each matched
// nothing, and "how do I get my meter data" found a calculator. The same gap was found on the agent side
// first, where a request for something the MCP server does without a tool returned whichever calculator
// shared a word.
test('the command bar finds the site\'s own pages, and still answers a tool and a place first', () => {
  const index = JSON.parse(readFileSync(join(out, 'command-index.json'), 'utf8'));
  const pages = index.filter((e) => e.kind === 'page');
  assert.ok(pages.length >= 25, `only ${pages.length} page entries`);
  // Every section and trust page is there, and every one leads somewhere the build actually wrote.
  for (const [, path] of TRUST_PAGES) assert.ok(pages.some((p) => p.url === path), `nothing in the index leads to ${path}`);
  for (const s of SECTIONS) assert.ok(pages.some((p) => p.url === s.path), `nothing in the index leads to ${s.path}`);
  for (const p of pages) assert.ok(existsSync(join(out, p.url, 'index.html')), `${p.title} points at ${p.url}, which was not built`);

  const top = (q) => searchCommands(q, index, 1)[0];
  for (const [query, url] of [['privacy', '/privacy/'], ['changelog', '/changelog/'], ['corrections', '/corrections/'], ['accessibility', '/accessibility/'], ['how do I get my meter data', '/learn/get-your-data/']]) {
    assert.equal(top(query)?.url, url, `"${query}" led to ${top(query)?.url ?? 'nothing'}`);
  }
  // Pages never displace what the bar was for: a query that fills a tool's inputs, and a place by name.
  assert.equal(top('12 MWh to MMBtu').id, 'calc.energy-units.convert');
  assert.equal(top('Austin Energy').url, '/utilities/1015/');
});

test('the command index carries places and stays inside its size budget (siting task 4.2)', () => {
  const index = JSON.parse(readFileSync(join(out, 'command-index.json'), 'utf8'));
  const places = index.filter((e) => e.kind === 'place');
  const kinds = new Set(places.map((e) => e.placeKind));
  for (const k of ['state', 'county', 'utility', 'balancing-authority', 'subregion']) assert.ok(kinds.has(k), `the index carries ${k} entries`);
  // Every place leads somewhere the build actually wrote.
  for (const p of places) {
    const [path] = p.url.split('#');
    assert.ok(existsSync(join(out, path, 'index.html')), `${p.title} points at ${path}, which was not built`);
  }
  // A ZIP, a county, a utility, and a balancing authority each match against the real index.
  const top = (q) => searchCommands(q, index, 1)[0];
  assert.equal(top('78701').url, '/lookup/#zip=78701');
  assert.match(top('Travis, TX').url, /^\/lookup\/#state=TX&county=48453$/);
  assert.equal(top('Austin Energy').url, '/utilities/1015/');
  assert.match(top('Electric Reliability Council of Texas').url, /^\/balancing-authorities\/erco\/$/);
  // Measured, not assumed: the figure recorded in design D7 of add-siting-and-timing.
  const size = indexSize(out);
  assert.deepEqual(checkIndexSize(out), []);
  console.log(`BUDGET command-index.json ${size.compressed.toLocaleString('en-US')} bytes compressed (${size.bytes.toLocaleString('en-US')} raw), budget ${INDEX_LIMIT.toLocaleString('en-US')}`);
});
