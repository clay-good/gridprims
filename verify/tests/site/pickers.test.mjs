// The interactive pickers' own arithmetic and messages: the ZIP error every
// picker shows, the rating table's temperature range, and the scenario page's
// signed figures, whose sign has to follow the number as shown.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseZip } from '../../../core/lib/zip-lookup.mjs';
import { createI18n } from '../../../site/lib/i18n.mjs';
import strings from '../../../site/strings/en-US.mjs';
import { zipErrorText } from '../../../site/pages/zip-utilities.js';
import { RANGE_C, readRange } from '../../../site/ui/line-rating-table.mjs';
import { pct, signedWhole } from '../../../site/ui/scenario.mjs';

const { t } = createI18n(strings, 'en-US');

test('a ZIP that parses has no error; one that does not gets its reason, and a dropped leading zero gets a suggestion', () => {
  assert.equal(zipErrorText(parseZip('78701'), t), '');
  assert.equal(zipErrorText(parseZip(''), t), strings['lookup.error.empty']);
  assert.match(zipErrorText(parseZip('2134'), t), /Did you mean 02134\?/);
  for (const bad of ['abcde', '123', '1234567']) assert.notEqual(zipErrorText(parseZip(bad), t), '', bad);
});

test('the rating table range reads typed minus signs and decimals, and refuses blanks, reversals, and runaway spans', () => {
  assert.deepEqual(readRange('-20', '45'), { from: -20, to: 45 });
  assert.deepEqual(readRange('−20', '45'), { from: -20, to: 45 }, 'a typographic minus is a minus');
  assert.deepEqual(readRange(' -20.5 ', '0'), { from: -20.5, to: 0 });
  assert.deepEqual(readRange(String(RANGE_C.min), String(RANGE_C.max)), { from: RANGE_C.min, to: RANGE_C.max });
  assert.equal(readRange('', '45'), null, 'a blank start is not 0 °C');
  assert.equal(readRange('-20', ''), null);
  assert.equal(readRange('10', '10'), null, 'the end must be above the start');
  assert.equal(readRange('30', '10'), null);
  assert.equal(readRange('abc', '10'), null);
  assert.equal(readRange('-1000000', '45'), null, 'a span that would build millions of rows is refused');
  assert.equal(readRange('-20', '1e9'), null);
});

test('a signed percent takes its sign from the rounded figure, so a tiny change never reads −0.0%', () => {
  assert.equal(pct(0.1234), '+12.3%');
  assert.equal(pct(-0.1234), '−12.3%');
  assert.equal(pct(0), '0.0%');
  assert.equal(pct(-0.0004), '0.0%');
  assert.equal(pct(0.0004), '0.0%');
  assert.equal(pct(-0.0005), '−0.1%');
  assert.equal(pct(null), null);
  assert.equal(pct(undefined), null);
});

test('a signed whole number uses a true minus and drops it when the figure rounds to zero', () => {
  assert.equal(signedWhole(-1234.6), '−1,235');
  assert.equal(signedWhole(1234.4), '1,234');
  assert.equal(signedWhole(-0.4), '0');
  assert.equal(signedWhole(0), '0');
});
