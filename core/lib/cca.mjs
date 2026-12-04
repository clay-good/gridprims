// Whether a community choice aggregator may be the generation half of a California bill
// (add-household-bill-check 1.3). Pure functions over the curated registry; nothing here makes a request.
//
// The answer is never "no CCA serves you". A CCA's membership is by city and no published dataset maps those
// cities to ZIPs (data/curated/cca.mjs says why), so the most this can honestly do is name the CCAs that say
// they serve a county the ZIP falls in, and leave the reader to recognise their own city.

import CCAS, { CHECKED, JURISDICTION_ONLY, SOURCES } from '../../data/curated/cca.mjs';

/**
 * The CCAs that name a county this ZIP falls in.
 * @param {{fips: string, state: string}[]} counties as lookupZip returns them
 * @returns {{inCalifornia: boolean, checked: string, served: object[], others: object[]}}
 */
export function ccasForCounties(counties) {
  const inCalifornia = (counties ?? []).some((c) => c.state === 'CA' || String(c.fips).startsWith('06'));
  if (!inCalifornia) return { inCalifornia: false, checked: CHECKED, served: [], others: [] };
  const want = new Set((counties ?? []).map((c) => String(c.fips)));
  const served = CCAS.filter((cca) => cca.counties.some(([fips]) => want.has(fips))).map((cca) => ({
    id: cca.id,
    name: cca.name,
    utility: cca.utility,
    members: cca.members,
    says: cca.says,
    url: SOURCES[cca.source].url,
    counties: cca.counties.filter(([fips]) => want.has(fips)).map(([, name]) => name),
  }));
  return { inCalifornia: true, checked: CHECKED, served, others: JURISDICTION_ONLY };
}

/**
 * What to tell the reader, in one sentence per CCA plus the caveat that makes the answer usable.
 * @param {ReturnType<typeof ccasForCounties>} found
 * @returns {string[]} an empty list outside California
 */
export function ccaNotes(found) {
  if (!found.inCalifornia) return [];
  const lines = found.served.map((c) => `${c.name} says it serves ${c.counties.join(' and ')}: ${c.members}. Its generation would replace ${c.utility}'s on your bill, with ${c.utility}'s exit fee (the PCIA) added.`);
  lines.push(found.served.length > 0
    ? `Whether a CCA serves you is settled by your city, not your county, and this cannot tell them apart: read the list above, or read your bill, which names the generation provider. A further ${found.others.length} California CCAs each serve a city or two and are mapped to no county here, so one of those may be yours instead. Service areas read ${found.checked}.`
    : `No California CCA names a county this ZIP falls in. That is not the same as none serving you: ${found.others.length} more CCAs each serve one city or a service area that could not be read. Service areas read ${found.checked}.`);
  return lines;
}
