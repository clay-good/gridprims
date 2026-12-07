// The workbench's service headroom panel in real browsers
// (add-electrification-tools 1.2): the two-week sample is too short, a
// four-month 15-minute file qualifies for the 30-day period with every step
// shown, and a site with solar gets no 30-day figure. It also adds a load by
// schedule and from the published typical pattern for a state's electric space
// heating (1.4), for a home and for a ComStock building type (1.5), each
// fetched for that state alone.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { findBrowser, launch, waitFor } from '../../lib/browser.mjs';
import { serve } from '../../lib/static-server.mjs';
import { sharedSite } from '../../lib/shared-site.mjs';
import { headroom } from '../../../core/lib/service-headroom.mjs';

const out = await sharedSite();
const FILE = join(import.meta.dirname, '../../fixtures/bill/files/ercot-4cp-2025.csv');
const peakKw = Math.max(...readFileSync(FILE, 'utf8').trim().split('\n').slice(1).map((l) => Number(l.split(',')[1]) * 4));
const want = headroom({ maxKw: peakKw, powerFactor: 0.95, volts: 480, phase: 3, ratingA: 2000 }).headroomA.toFixed(1);
const run = (fields) => `(() => { const f = document.querySelector('[data-headroom-form]'); ${fields} f.requestSubmit(); })()`;

for (const kind of ['chrome', 'firefox']) {
  const skip = !findBrowser(kind) && `${kind} is not installed`;

  test(`${kind}: service headroom: too little data, then a 30-day figure with its steps, then no figure for a solar site; EV charging and a new load against it`, { skip, timeout: 60_000 }, async () => {
    const server = await serve(out);
    const browser = await launch(kind);
    try {
      await browser.goto(`${server.url}/files/`);
      await waitFor(browser, "document.documentElement.dataset.ready === 'true' && document.querySelector('[data-headroom]').dataset.ready && document.querySelector('#cp-year option')");
      // No edition is chosen for the user.
      await browser.evaluate(run(''));
      await waitFor(browser, "document.querySelector('[data-headroom]').dataset.ran === '1'");
      assert.match(await browser.evaluate("document.querySelector('[data-headroom-result]').textContent"), /Choose the NEC edition/);
      // The sample covers two weeks.
      await browser.evaluate(run("f.edition.value = '2023';"));
      await waitFor(browser, "document.querySelector('[data-headroom]').dataset.ran === '2'");
      assert.match(await browser.evaluate("document.querySelector('[data-headroom-result]').textContent"), /At least 30 days of 15-minute data, or 12 months, are needed/);

      const b64 = readFileSync(FILE).toString('base64');
      await browser.evaluate(`(() => {
        const dt = new DataTransfer();
        dt.items.add(new File([Uint8Array.from(atob('${b64}'), (c) => c.charCodeAt(0))], 'ercot-4cp-2025.csv'));
        const input = document.querySelector('[data-file]'); input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
      })()`);
      await waitFor(browser, "/ercot-4cp-2025\\.csv/.test(document.querySelector('[data-receipt]').textContent)");
      await browser.evaluate(run("f.volts.value = '480'; f.phase.value = '3'; f.rating.value = '2000'; f.pf.value = '0.95'; f.edition.value = '2023';"));
      await waitFor(browser, "document.querySelector('[data-headroom]').dataset.ran === '3'");
      const text = await browser.evaluate("document.querySelector('[data-headroom-result]').textContent");
      assert.equal(await browser.evaluate("document.querySelector('[data-headroom-amps]').textContent"), `${Number(want).toLocaleString('en-US', { minimumFractionDigits: 1 })} A`);
      assert.match(text, /days in a row/);
      assert.match(text, /2023 NEC 220\.87/);
      assert.match(text, /authority having jurisdiction/);
      assert.ok(await browser.evaluate("!!document.querySelector('[data-balanced]')"), 'the balanced-phase note sits beside the maximum demand');
      assert.equal(await browser.evaluate("document.querySelectorAll('[data-headroom-steps] li').length"), 8);
      assert.ok(await browser.evaluate("!!document.querySelector('[data-headroom-print]')"));
      // With solar, the 30-day figure is withheld.
      await browser.evaluate(run('f.generation.checked = true;'));
      await waitFor(browser, "document.querySelector('[data-headroom]').dataset.ran === '4'");
      assert.match(await browser.evaluate("document.querySelector('[data-headroom-result]').textContent"), /does not allow the 30-day option/);
      assert.equal(await browser.evaluate("document.querySelector('[data-headroom-amps]')"), null);

      // EV charging on the same file, checked against the headroom once it is back.
      await browser.evaluate(run('f.generation.checked = false;'));
      await waitFor(browser, "document.querySelector('[data-headroom]').dataset.ran === '5'");
      await browser.evaluate("(() => { const f = document.querySelector('[data-ev-form]'); f.groups.value = '10 buses, 300 kWh, 60 kW, 20:00 to 00:00\\n10 vehicles, 120 kWh, 60 kW, 18:00 to 06:00'; f.requestSubmit(); })()");
      await waitFor(browser, "document.querySelector('[data-ev]').dataset.ran === '1'");
      const ev = await browser.evaluate("document.querySelector('[data-ev-result]').textContent");
      assert.match(ev, /at most 240\.0 kWh in its dwell at full power, 60\.0 kWh short/);
      assert.match(ev, /The highest monthly peak goes from [\d,.]+ kW to [\d,.]+ kW with unmanaged charging, or [\d,.]+ kW with managed charging\./);
      assert.equal(await browser.evaluate("document.querySelectorAll('[data-ev-month]').length"), 4, 'June to September');
      assert.match(await browser.evaluate("document.querySelector('[data-ev-service]').textContent"), /Unmanaged: [\d,.]+ kW at 125% at the site peak, against [\d,.]+ kVA of headroom\./);

      // A new load by schedule: 50 kW every hour raises each month's peak by 50 kW, and the headroom is rechecked.
      await browser.evaluate("(() => { const f = document.querySelector('[data-added-form]'); f.kind.value = 'schedule'; f.kind.dispatchEvent(new Event('change')); f.schedule.value = Array(24).fill(50).join(' '); f.requestSubmit(); })()");
      await waitFor(browser, "document.querySelector('[data-added]').dataset.ran === '1'");
      assert.equal(await browser.evaluate("document.querySelectorAll('[data-added-month]').length"), 4);
      assert.match(await browser.evaluate("document.querySelector('[data-added-steps]').textContent"), /the same every month/);
      const [before, after] = await browser.evaluate("[...document.querySelector('[data-added-month]').querySelectorAll('td')].slice(0, 2).map((td) => Number(td.textContent.replace(/,/g, '')))");
      assert.ok(Math.abs(after - before - 50) < 0.11, `${before} → ${after}`);
      assert.match(await browser.evaluate("document.querySelector('[data-added-headroom]').textContent"), /Service headroom goes from [\d,.]+ A to [\d,.]+ A\./);

      // The published typical pattern instead of a file: a state and the kWh a year. This file is June to
      // September, where Minnesota's stock does almost no electric heating, so almost none of the year's kWh
      // lands in it and the peaks barely move. The receipt names the state and says whose pattern it is.
      await browser.evaluate("(() => { const f = document.querySelector('[data-added-form]'); f.kind.value = 'typical'; f.kind.dispatchEvent(new Event('change')); f.state.value = 'MN'; f.annual.value = '12000'; f.requestSubmit(); })()");
      await waitFor(browser, "document.querySelector('[data-added]').dataset.ran === '2'");
      const steps = await browser.evaluate("document.querySelector('[data-added-steps]').textContent");
      assert.match(steps, /typical pattern for electric space heating in Minnesota/);
      assert.match(steps, /12,000 kWh a year/);
      assert.match(steps, /this is the stock's pattern, not one home's/);
      const summer = await browser.evaluate("[...document.querySelectorAll('[data-added-month]')].map((tr) => Number(tr.querySelectorAll('td')[2].textContent.replace(/,/g, '')))");
      assert.ok(summer.every((kwh) => kwh > 0), `${summer}`);
      assert.ok(summer.reduce((a, b) => a + b, 0) < 120, `June to September should hold under 1% of the year: ${summer}`);
      // The same for a business: a ComStock building type, whose pattern comes from the state's separate
      // commercial file. A Minnesota primary school puts about 2% of its year's heating into June to September,
      // twice what the homes do, and September is the largest of the four because the building reopens in it.
      // The receipt names the school stock rather than letting it read as one building's.
      await browser.evaluate("(() => { const f = document.querySelector('[data-added-form]'); f.building.value = 'primaryschool'; f.annual.value = '40000'; f.requestSubmit(); })()");
      await waitFor(browser, "document.querySelector('[data-added]').dataset.ran === '3'");
      const comSteps = await browser.evaluate("document.querySelector('[data-added-steps]').textContent");
      assert.match(comSteps, /from the primary school stock of NLR's End-Use Load Profiles \(ComStock AMY2018\)/);
      assert.match(comSteps, /40,000 kWh a year/);
      assert.match(comSteps, /not one building's/);
      const school = await browser.evaluate("[...document.querySelectorAll('[data-added-month]')].map((tr) => Number(tr.querySelectorAll('td')[2].textContent.replace(/,/g, '')))");
      const schoolSummer = school.reduce((a, b) => a + b, 0);
      assert.ok(schoolSummer > 400 && schoolSummer < 1_200, `a school's June to September should hold a few percent of the year: ${school}`);
      assert.equal(Math.max(...school), school[3], `September should be the largest of the four: ${school}`);

      // Asking for the pattern without a state or the kWh is refused, not guessed at.
      await browser.evaluate("(() => { const f = document.querySelector('[data-added-form]'); f.building.value = 'home'; f.state.value = ''; f.requestSubmit(); })()");
      await waitFor(browser, "document.querySelector('[data-added]').dataset.ran === '4'");
      assert.match(await browser.evaluate("document.querySelector('[data-added-result]').textContent"), /Choose a state and the kWh a year first\./);
    } finally {
      await browser.close();
      await server.close();
    }
  });
}
