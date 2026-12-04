// Watching for an edition nobody can predict a URL for.
//
// Most datasets here are refreshed by the daily run, which knows how to build
// the next release's address. A few are not: EPA posts each eGRID under an
// upload-month path, LBNL the same, so a new edition is a hand-made bump. The
// ledger will say such a dataset is late, correctly, and go on saying it while
// nothing looks at the publisher's page — the recheck lives in a person's
// memory, which is where the previous miss came from.
//
// So a registry entry may declare an `editionWatch`: the page to read, a
// pattern whose first group is the edition's number, and the number we hold.
// The weekly link check already fetches that page, so reading it costs nothing
// extra, and anything newer than what we hold is named in the run's note. It
// reads and names; the bump stays a person's, because a new edition usually
// moves columns as well as numbers.

/**
 * The page's words, without markup or scripts, so an edition named in a script
 * tag or a stylesheet is not mistaken for one the page offers.
 * @param {Uint8Array} bytes @param {string} type the content type
 * @returns {string | null} null when the answer is not text
 */
export function pageWords(bytes, type = '') {
  if (!/html|xml|text|json/.test(type)) return null;
  return new TextDecoder().decode(bytes)
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');
}

/**
 * Editions the page names that are newer than the one we hold.
 * @param {Uint8Array} bytes the page @param {string} type its content type
 * @param {{pattern: string, have: number}} watch
 * @returns {number[]} newest first; empty when the page says nothing new, or is not text
 */
export function newerEditions(bytes, type, watch) {
  const words = pageWords(bytes, type);
  if (words === null) return [];
  const found = new Set();
  for (const m of words.matchAll(new RegExp(watch.pattern, 'gi'))) {
    const n = Number(m[1]);
    if (Number.isFinite(n) && n > watch.have) found.add(n);
  }
  return [...found].sort((a, b) => b - a);
}

/**
 * Every edition watch the registry declares, by the page it reads.
 * @param {Array<any>} entries registry entries
 * @returns {Map<string, {id: string, pattern: string, have: number}>}
 */
export function editionWatches(entries) {
  const m = new Map();
  for (const e of entries) if (e.editionWatch) m.set(e.editionWatch.url, { id: e.id, pattern: e.editionWatch.pattern, have: e.editionWatch.have });
  return m;
}

/**
 * The sentence a run adds when a watched page names something newer.
 * @param {Array<{id: string, url: string, editions: number[]}>} found
 */
export function editionNote(found) {
  if (found.length === 0) return null;
  const each = found.map((f) => `${f.id} names ${f.editions.join(', ')} on ${f.url}`);
  return `${found.length} watched ${found.length === 1 ? 'page names an edition' : 'pages name editions'} newer than the one held: ${each.join('; ')}. A new edition is a hand-made bump: read it before refreshing, since a new edition can move columns as well as numbers.`;
}
