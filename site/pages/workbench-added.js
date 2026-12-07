// The added-load panel: a shape file, a schedule, or the published typical
// pattern for a state's electric space heating, for a home or for a commercial
// building type, on the loaded file, with the combined load priced on the
// bill panel's rate and checked against the
// headroom panel's inputs when those have run. The shape file stays on this device.

import { alignSchedule, alignShape, combined, readSchedule, readShape } from '../../core/lib/added-load.mjs';
import { HOME_STOCK, buildingStock, heatSchedule } from '../../core/lib/typical-shape.mjs';
import { fifteenMinute, headroomReport, maxDemand, sufficiency } from '../../core/lib/service-headroom.mjs';
import { intervalBills } from '../../core/lib/interval-bill.mjs';
import { renderAdded } from '../ui/workbench-added.mjs';

/** @param {{i18n: any, view: () => any, priced: () => any, headroom: {state: () => any, params: () => any}, emissions?: Function}} p */
export function setupAdded({ i18n, view, priced, headroom, emissions }) {
  const panel = document.querySelector('[data-added]');
  const form = panel.querySelector('[data-added-form]');
  const out = panel.querySelector('[data-added-result]');
  const show = (r) => { out.innerHTML = String(renderAdded(r, i18n)); panel.dataset.ran = String(Number(panel.dataset.ran ?? 0) + 1); };
  form.kind.addEventListener('change', () => {
    const kind = form.kind.value;
    panel.querySelectorAll('[data-added-file]').forEach((el) => { el.hidden = kind !== 'file'; });
    panel.querySelector('[data-added-schedule]').hidden = kind !== 'schedule';
    panel.querySelector('[data-added-typical]').hidden = kind !== 'typical';
  });

  // The state's typical electric space heating, fetched once per state; only that state's file is asked for, and
  // the commercial patterns are a separate file, so a household never fetches them.
  const shapes = new Map();
  const get = (path) => fetch(path).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))));
  const stateShape = (key, path) => shapes.get(key) ?? shapes.set(key, get(path)).get(key);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = view();
    if (!v) return;
    let aligned;
    if (form.kind.value === 'schedule') {
      const sched = readSchedule(form.schedule.value);
      if (sched.status !== 'ok') return show(sched);
      aligned = alignSchedule(v.series, sched, v.zone);
    } else if (form.kind.value === 'typical') {
      const st = form.state.value;
      const building = form.building.value;
      const annual = Number(form.annual.value);
      if (!st || !(annual > 0)) return show({ status: 'refused', reason: i18n.t('added.noState') });
      const home = building === 'home';
      const key = home ? st : `${st}-commercial`;
      let published;
      try {
        published = await stateShape(key, `/load-shapes/${key}.json`);
      } catch {
        shapes.delete(key);
        return show({ status: 'refused', reason: i18n.t('added.noTypical') });
      }
      // A state publishes no aggregate for a building type it has too few of; that type is absent from its file.
      const picked = home ? published : (building === 'stock' ? published.stock : published.types[building]);
      if (!picked) return show({ status: 'refused', reason: i18n.t('added.noBuilding') });
      const stock = home ? HOME_STOCK : buildingStock(building === 'stock' ? 'commercial' : picked.name.toLowerCase());
      const sched = heatSchedule(picked.electricHeat, annual, form.state.selectedOptions[0].textContent, stock);
      if (sched.status !== 'ok') return show(sched);
      aligned = alignSchedule(v.series, sched, v.zone);
    } else {
      const f = form.file.files[0];
      if (!f) return show({ status: 'refused', reason: i18n.t('added.noFile') });
      const shape = readShape(await f.text(), { zone: v.zone, basis: form.basis.value, unit: form.unit.value || undefined });
      if (shape.status !== 'ok') return show(shape);
      aligned = alignShape(v.series, shape, v.zone);
    }
    const result = combined(v.series, aligned.added, v.zone);
    const r = { status: 'ok', steps: aligned.steps, result };
    const p = priced();
    if (p) {
      const total = (s) => intervalBills(s, p.rec, { zone: v.zone }).months.reduce((n, m) => n + m.total, 0);
      r.bills = { before: total(v.series), after: total(result.series) };
    }
    const params = headroom.params();
    if (params && headroom.state()?.status === 'ok') {
      const q = fifteenMinute(result.series);
      const s = q.status === 'ok' ? sufficiency(q.series, v.zone) : q;
      r.headroom = s.status === 'ok' ? { ...headroomReport({ maxKw: maxDemand(q.series, s.fromMs, s.toMs).kw, period: s.period, ...params }), beforeA: headroom.state().h.headroomA } : s;
    }
    // Hourly CO2 before and after, on the region and years the carbon panel already read.
    const before = emissions?.(v.series, v.zone);
    if (before) {
      const after = before.status === 'ok' ? emissions(result.series, v.zone) : before;
      r.emissions = before.status === 'ok' && after.status === 'ok'
        ? { before: before.e.t, after: after.e.t, ba: after.e.ba }
        : { reason: after.reason ?? before.reason };
    }
    show(r);
  });
  panel.dataset.ready = 'true';
}
