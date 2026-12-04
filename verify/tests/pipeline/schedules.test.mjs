// Every dataset is either on a schedule or held by hand on purpose
// (platform/automation, platform/data-operations). eGRID was 307 days past due
// with nothing looking at it, because "no workflow lists it" was written
// nowhere: these tests hold the schedule and the by-hand list to each other,
// so a dataset cannot arrive unwatched and unexplained.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { UNSCHEDULED, WORKFLOWS } from '../../../pipeline/workflows.mjs';
import { registryEntries } from '../../../pipeline/link-check.mjs';
import { ROOT } from '../../../pipeline/run.mjs';

const entries = await registryEntries(ROOT);
const ids = entries.map((e) => e.id);
const scheduled = new Set(WORKFLOWS.flatMap((w) => w.datasets));

test('every registered dataset is on a schedule or named as held by hand, and never both', () => {
  for (const id of ids) {
    const onSchedule = scheduled.has(id);
    const byHand = Object.hasOwn(UNSCHEDULED, id);
    assert.ok(onSchedule || byHand, `${id} is registered but no workflow runs it and pipeline/workflows.mjs does not say why`);
    assert.ok(!(onSchedule && byHand), `${id} is both on a schedule and named as held by hand`);
  }
  for (const id of Object.keys(UNSCHEDULED)) assert.ok(ids.includes(id), `${id} is named as held by hand but has no registry entry`);
  assert.equal(scheduled.size + Object.keys(UNSCHEDULED).length, ids.length);
});

test('a dataset a workflow names has a registry entry to run', () => {
  for (const w of WORKFLOWS) for (const id of w.datasets) assert.ok(ids.includes(id), `${w.id} names ${id}, which has no registry entry`);
});

test('each dataset held by hand says why, in a sentence', () => {
  for (const [id, why] of Object.entries(UNSCHEDULED)) {
    assert.equal(typeof why, 'string', id);
    assert.ok(why.length > 40, `${id}: too short to be a reason: ${why}`);
    assert.match(why, /\.$/, `${id}: not a sentence: ${why}`);
  }
});

test('a dataset whose page can be read for a newer edition says so where it is held by hand', () => {
  for (const e of entries.filter((x) => x.editionWatch)) {
    assert.ok(Object.hasOwn(UNSCHEDULED, e.id), `${e.id} watches for an edition but is on a schedule`);
    assert.match(UNSCHEDULED[e.id], /editionWatch/, `${e.id}: its reason does not point at the watch that covers it`);
  }
  // A release watch is the machinery for an automatic refresh, so a dataset
  // that has one and no schedule is the eGRID case: it must say why, not be
  // left to be noticed. epa-camd is that case today.
  const unscheduledWithWatch = entries.filter((e) => e.releaseWatch && !scheduled.has(e.id)).map((e) => e.id);
  for (const id of unscheduledWithWatch) assert.ok(UNSCHEDULED[id]?.includes('release watch'), `${id} has a release watch and no schedule; its reason must name that`);
  assert.deepEqual(unscheduledWithWatch, ['epa-camd']);
});
