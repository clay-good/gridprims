// The workbench's bill on a meter file in real browsers (load and bill
// analyzer task 3.3): the sample file priced on an Austin Energy commercial
// rate, month by month, with each demand line naming the interval that set it
// and showing it on the chart; only the rate files of the utilities shown are fetched.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { findBrowser, launch, waitFor } from '../../lib/browser.mjs';
import { serve } from '../../lib/static-server.mjs';
import { sharedSite } from '../../lib/shared-site.mjs';
import { rateBucket } from '../../../core/lib/tariff-record.mjs';

const out = await sharedSite();
// The URDB snapshot the built site serves, so a refreshed snapshot does not fail this test.
const urdbAsOf = JSON.parse(readFileSync(join(out, `data/urdb/${JSON.parse(readFileSync(join(out, 'data/urdb/current.json'), 'utf8')).version}/manifest.json`), 'utf8')).asOf;
const ratesOf = (id) => JSON.parse(readFileSync(join(out, `bills/rates/${rateBucket(id)}.json`), 'utf8')).rates.filter((r) => String(r.utilityId) === String(id));
const austin = ratesOf(1015);
// A rate the sample office (a peak well under 300 kW) is eligible for, with a monthly demand charge.
const pick = austin.findIndex((r) => /^Commercial - Secondary Voltage 10kW-300kW - Inside/.test(r.name));

for (const kind of ['chrome', 'firefox']) {
  const skip = !findBrowser(kind) && `${kind} is not installed`;

  test(`${kind}: opened from a utility page, the bill panel is on that utility's rates without a ZIP`, { skip, timeout: 90_000 }, async () => {
    const log = [];
    const server = await serve(out, { onRequest: (r) => log.push(r.url) });
    const browser = await launch(kind);
    try {
      await browser.goto(`${server.url}/files/#plans&utility=1015&state=TX`);
      await waitFor(browser, "document.documentElement.dataset.ready === 'true' && document.documentElement.dataset.utilityPreset === '1015'");
      await waitFor(browser, `document.querySelectorAll('#bill-rate option').length === ${austin.length}`);
      assert.deepEqual(await browser.evaluate("[...document.querySelectorAll('#bill-utility option')].map((o) => o.textContent)"), ['Austin Energy · TX']);
      assert.equal(await browser.evaluate("document.querySelector('#cp-program').value"), 'ercot-4cp', 'the preset reaches the coincident-peak panel too');
      assert.deepEqual(log.filter((u) => /utility=|1015/.test(u)), [], 'the fragment is never sent');
    } finally {
      await browser.close();
      await server.close();
    }
  });

  test(`${kind}: the sample file on an Austin Energy demand rate: monthly bills, the demand line's setting interval, shown on the chart`, { skip, timeout: 90_000 }, async () => {
    const log = [];
    const server = await serve(out, { onRequest: (r) => log.push(r.url) });
    const browser = await launch(kind);
    try {
      await browser.goto(`${server.url}/files/`);
      await waitFor(browser, "document.documentElement.dataset.ready === 'true' && document.querySelector('[data-bill]').dataset.ready");
      log.length = 0;
      await browser.evaluate("(() => { document.querySelector('#bill-zip').value = '78701'; document.querySelector('[data-bill-zip]').requestSubmit(); })()");
      await waitFor(browser, "!document.querySelector('[data-bill-rate-field]').hidden");
      await browser.evaluate("(() => { const s = document.querySelector('#bill-utility'); s.value = [...s.options].find((o) => o.textContent === 'Austin Energy · TX').value; s.dispatchEvent(new Event('change')); })()");
      await waitFor(browser, `document.querySelectorAll('#bill-rate option').length === ${austin.length}`);
      assert.equal(await browser.evaluate("document.querySelector('#cp-program').value"), 'ercot-4cp', 'Austin Energy is in ERCOT');
      await browser.evaluate(`(() => { const s = document.querySelector('#bill-rate'); s.value = '${pick}'; s.dispatchEvent(new Event('change')); })()`);
      await waitFor(browser, `document.querySelector('[data-bill]').dataset.priced === ${JSON.stringify(austin[pick].id)}`);
      const months = await browser.evaluate("document.querySelectorAll('[data-bill-month]').length");
      assert.ok(months >= 1);
      assert.match(await browser.evaluate("document.querySelector('[data-bill-total]').textContent"), /^\$[\d,]+\.\d\d$/);
      assert.match(await browser.evaluate("document.querySelector('[data-bill-result]').textContent"), new RegExp(`URDB rate ${austin[pick].id}`));
      const ms = await browser.evaluate("document.querySelector('[data-line=demand] [data-show-ms]').dataset.showMs");
      assert.match(await browser.evaluate("document.querySelector('[data-line=demand] [data-show-ms]').textContent"), /^Set by \w{3} \d+, \d{4} at \d+:\d\d (am|pm), [\d.,]+ kW: show on the chart$/);
      // An actual bill 6% above the first month's computed total: the difference and its causes, never a billing error.
      const first = await browser.evaluate("document.querySelector('[data-bill-month]').dataset.billMonth");
      const computed = await browser.evaluate("Number(document.querySelector('[data-bill-month] summary').textContent.match(/\\$([\\d,]+\\.\\d\\d)/)[1].replace(/,/g, ''))");
      const actual = (Math.round(computed * 106) / 100).toFixed(2);
      await browser.evaluate(`(() => { const i = document.querySelector('[data-actual="${first}"]'); i.value = '${actual}'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      await waitFor(browser, `document.querySelector('[data-compare="${first}"]').textContent.includes('Common reasons')`);
      const said = await browser.evaluate(`document.querySelector('[data-compare="${first}"]').textContent`);
      assert.match(said, /\(\+6%\)/);
      assert.match(said, /A difference does not mean a billing error\./);
      // Every commercial rate on the file, ranked, then again with 20 kW shifted from 2 pm to 11 am on weekdays.
      await browser.evaluate("document.querySelector('[data-compare-run]').click()");
      await waitFor(browser, "document.querySelector('[data-bill]').dataset.compared === '1'");
      const ranked = await browser.evaluate("[...document.querySelectorAll('[data-ranking] tbody tr')].map((r) => r.dataset.rateId)");
      const listed = await browser.evaluate("document.querySelectorAll('[data-compare-result] li').length");
      assert.equal(ranked.length + listed, austin.filter((r) => r.sector === 'Commercial').length, 'every commercial rate is ranked or listed as not eligible');
      assert.ok(ranked.includes(austin[pick].id));
      assert.match(await browser.evaluate("document.querySelector('[data-compare-result]').textContent"), /Based on how this file used power\./);
      // A proposal: the fixed charge raised by $10 a month shows in the difference list and the impact, and the draft states it.
      assert.equal(await browser.evaluate("document.querySelector('[data-proposal]').hidden"), false);
      const fixedNow = Number(await browser.evaluate("document.querySelector('[data-path=fixed]').value"));
      await browser.evaluate(`(() => { document.querySelector('[data-path=fixed]').value = '${fixedNow + 10}'; document.querySelector('[data-proposal-run]').click(); })()`);
      await waitFor(browser, "document.querySelector('[data-proposal]').dataset.compared === '1'");
      assert.match(await browser.evaluate("document.querySelector('[data-differences]').textContent"), /^Fixed charge: \$[\d.,]+ → \$[\d.,]+ per month$/);
      assert.match(await browser.evaluate("document.querySelector('[data-proposal-diff]').textContent"), /^\+\$10\.00$/, 'the sample covers one month');
      await browser.evaluate("(() => { const f = document.querySelector('[data-draft-form]'); f.state.value = 'TX'; f.state.dispatchEvent(new Event('change')); f.docket.value = '55555'; f.requestSubmit(); })()");
      await waitFor(browser, "document.querySelector('[data-proposal]').dataset.draft");
      const draft = await browser.evaluate("document.querySelector('[data-proposal]').dataset.draft");
      assert.match(draft, /^To the Public Utility Commission of Texas, regarding docket 55555:/);
      assert.match(draft, /\[Your own views go here\.\]/);
      assert.doesNotMatch(draft, /sample-office-15min/);
      // The only actions are copy, print, and links to the regulator's own pages.
      assert.equal(await browser.evaluate("document.querySelectorAll('[data-draft-result] button').length"), 2);
      assert.match(await browser.evaluate("document.querySelector('[data-regulator-links] a').href"), /^https:\/\/[^/]*puc\.texas\.gov\//);
      // How unusual the file's weather was: the nearest station's degree days over the file's dates against normal.
      const before = log.length;
      await browser.evaluate("(() => { document.querySelector('#proposal-zip').value = '78701'; document.querySelector('[data-proposal-weather-zip]').requestSubmit(); })()");
      await waitFor(browser, "document.querySelector('[data-proposal]').dataset.weather");
      const unusual = await browser.evaluate("document.querySelector('[data-proposal-weather-note]').textContent");
      assert.match(unusual, /How unusual the weather was: from June 1, 2026 to June 14, 2026, .+ \(station \w+\) recorded .+cooling degree days.+ at base 65 °F/);
      assert.match(unusual, /1991–2020 daily normals/);
      assert.deepEqual(log.slice(before).filter((u) => /78701|USW/.test(u)), [], 'no request names the ZIP or the station');
      // The comparison card: the top three rates, the period, the URDB date, and gridprims.com.
      await browser.evaluate("document.querySelector('[data-copy-card=ranking]').click()");
      await waitFor(browser, "document.querySelector('[data-bill]').dataset.card?.startsWith('What this load would have cost')");
      const card = await browser.evaluate("document.querySelector('[data-bill]').dataset.card");
      assert.match(card, /^What this load would have cost on Austin Energy's rates, 2026-06-01 to 2026-06-14:\n1\. /);
      assert.match(card, new RegExp(`snapshot of ${urdbAsOf}\\.\\ngridprims\\.com · workbench `), 'the card names the snapshot the site serves');
      await browser.evaluate("(() => { const f = document.querySelector('[data-shift]'); f.kw.value = '20'; f.from.value = '14'; f.to.value = '11'; f.requestSubmit(); })()");
      await waitFor(browser, "document.querySelector('[data-bill]').dataset.compared === '2'");
      assert.match(await browser.evaluate("document.querySelector('[data-compare-result] .strip').textContent"), /With 20 kW moved from 2 pm to 11 am for 4 hours, on weekdays\./);
      // The battery screen on the same rate: savings, the upper-bound label, and what it leaves out.
      await browser.evaluate("(() => { const f = document.querySelector('[data-screen]'); f.power.value = '20'; f.energy.value = '40'; f.cost.value = '30000'; f.requestSubmit(); })()");
      await waitFor(browser, "document.querySelector('[data-bill]').dataset.screened === '1'");
      assert.match(await browser.evaluate("document.querySelector('[data-screen-savings]').textContent"), /^\$[\d,]+\.\d\d$/);
      assert.match(await browser.evaluate("document.querySelector('[data-upper-bound]').textContent"), /upper bound/);
      assert.match(await browser.evaluate("document.querySelector('[data-excluded]').textContent"), /^Not modeled: auxiliary load, forecast error/);
      assert.match(await browser.evaluate("document.querySelector('[data-payback]').textContent"), /^Simple payback: [\d.,]+ years\.$|^With no annual savings/);
      await browser.evaluate("document.querySelector('[data-line=demand] [data-show-ms]').click()");
      await waitFor(browser, `document.querySelector('[data-chart]').dataset.highlight === '${ms}'`);
      // The first utility listed is shown on arrival, then the chosen one: no other utility's rates are fetched.
      const fetched = [...new Set(log.map((u) => new URL(u, server.url).pathname).filter((p) => p.startsWith('/bills/rates/')))].sort();
      assert.deepEqual(fetched, [...new Set([1015, 44372].map((id) => `/bills/rates/${rateBucket(id)}.json`))].sort(), 'one bucket a utility, and no other');
    } finally {
      await browser.close();
      await server.close();
    }
  });
}

// A utility with an EV plan among its residential rates, a ZIP it serves, and its name in the lookup.
const evUtility = (() => {
  const shards = readdirSync(join(out, 'lookup')).filter((f) => /^[A-Z]{2}\.json$/.test(f)).map((f) => JSON.parse(readFileSync(join(out, 'lookup', f), 'utf8')));
  const byUtility = new Map();
  for (const f of readdirSync(join(out, 'bills/rates')).sort()) {
    for (const r of JSON.parse(readFileSync(join(out, 'bills/rates', f), 'utf8')).rates) {
      if (r.sector !== 'Residential') continue;
      (byUtility.get(Number(r.utilityId)) ?? byUtility.set(Number(r.utilityId), []).get(Number(r.utilityId))).push(r);
    }
  }
  for (const [id, res] of [...byUtility].sort((a, b) => a[0] - b[0])) {
    const ev = res.find((r) => /electric vehicle/i.test(r.name) && !r.unmodeled.length);
    const plain = res.find((r) => /^Residential( Service)?$/i.test(r.name) && !r.unmodeled.length);
    if (!ev || !plain) continue;
    for (const sh of shards) {
      if (!sh.utilities[id]) continue;
      const zip = Object.entries(sh.zctas).find(([, cs]) => cs.length === 1 && sh.counties[cs[0][0]]?.utilities.includes(id))?.[0];
      if (zip) return { id, ev, plain, zip, option: `${sh.utilities[id].name} · ${sh.state}` };
    }
  }
  return null;
})();

for (const kind of ['chrome', 'firefox']) {
  const skip = (!findBrowser(kind) && `${kind} is not installed`) || (!evUtility && 'no utility with an EV plan');

  test(`${kind}: household plans: an EV plan waits under "Requires" until "I have an electric vehicle" is checked`, { skip, timeout: 90_000 }, async () => {
    const server = await serve(out);
    const browser = await launch(kind);
    try {
      await browser.goto(`${server.url}/files/`);
      await waitFor(browser, "document.documentElement.dataset.ready === 'true' && document.querySelector('[data-bill]').dataset.ready");
      await browser.evaluate(`(() => { document.querySelector('#bill-zip').value = '${evUtility.zip}'; document.querySelector('[data-bill-zip]').requestSubmit(); })()`);
      await waitFor(browser, `[...document.querySelectorAll('#bill-utility option')].some((o) => o.textContent === ${JSON.stringify(evUtility.option)})`);
      await browser.evaluate(`(() => { const s = document.querySelector('#bill-utility'); s.value = [...s.options].find((o) => o.textContent === ${JSON.stringify(evUtility.option)}).value; s.dispatchEvent(new Event('change')); })()`);
      await waitFor(browser, `[...document.querySelectorAll('#bill-rate option')].some((o) => o.textContent.startsWith(${JSON.stringify(evUtility.plain.name)}))`);
      await browser.evaluate(`(() => { const s = document.querySelector('#bill-rate'); s.value = [...s.options].find((o) => o.textContent.startsWith(${JSON.stringify(evUtility.plain.name + ' · ')})).value; s.dispatchEvent(new Event('change')); })()`);
      await waitFor(browser, `document.querySelector('[data-bill]').dataset.priced === ${JSON.stringify(evUtility.plain.id)}`);
      assert.equal(await browser.evaluate("document.querySelector('[data-conditions]').hidden"), false);
      const runs = Number(await browser.evaluate("document.querySelector('[data-bill]').dataset.compared ?? 0"));
      await browser.evaluate("document.querySelector('[data-compare-run]').click()");
      await waitFor(browser, `document.querySelector('[data-bill]').dataset.compared === '${runs + 1}'`);
      assert.ok(await browser.evaluate(`!!document.querySelector('[data-requires] [data-rate-id="${evUtility.ev.id}"]')`), 'the EV plan is under Requires');
      assert.match(await browser.evaluate("document.querySelector('[data-compare-result]').textContent"), /Based on your past 12 months of use\./);
      await browser.evaluate("(() => { const b = document.querySelector('[data-conditions] input[value=electric-vehicle]'); b.checked = true; b.dispatchEvent(new Event('change', { bubbles: true })); })()");
      await waitFor(browser, `document.querySelector('[data-bill]').dataset.compared === '${runs + 2}'`);
      assert.ok(await browser.evaluate(`!!document.querySelector('[data-ranking] [data-rate-id="${evUtility.ev.id}"]')`), 'now ranked');
      // A discount program is ticked, not chosen as a plan: every ranked plan then says whether it applied, and why not.
      assert.equal(await browser.evaluate("document.querySelector('[data-programs]').hidden"), false);
      await browser.evaluate("(() => { const b = document.querySelector('[data-programs] input[value=care]'); b.checked = true; b.dispatchEvent(new Event('change', { bubbles: true })); })()");
      await waitFor(browser, `document.querySelector('[data-bill]').dataset.compared === '${runs + 3}'`);
      const notes = JSON.parse(await browser.evaluate("JSON.stringify([...document.querySelectorAll('[data-ranking] [data-rate-id]')].map((r) => r.querySelectorAll('[data-program-note]').length))"));
      assert.ok(notes.length && notes.every((n) => n >= 1), `every ranked plan carries a program note: ${notes}`);
    } finally {
      await browser.close();
      await server.close();
    }
  });
}
