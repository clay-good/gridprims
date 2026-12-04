// The site's own pages for the command bar (siting/home-and-shell, "One centred search bar under the
// read-out"). The index carried tools, glossary terms and places, so the one search bar could not find the
// site: "privacy", "changelog" and "corrections" each matched nothing, and "how do I get my meter data" found
// a calculator. The same gap was found on the agent side first, where a request for something the MCP server
// does without a tool returned whichever calculator shared a word (mcp/surface.mjs, CAPABILITIES).
//
// Entries carry a title, a URL and the words a visitor would type. The index is fetched whole on first focus,
// so this stays to the sections, the trust pages, the explainers and the one guide page; a per-utility guide
// is reached from its utility, which is already indexed as a place.

import { SECTIONS } from '../ui/sections.mjs';
import { TRUST_PAGES } from '../templates/layout.mjs';
import { explainerPath } from '../templates/explainer.mjs';

/** Words a visitor types that the page's own title does not contain. */
const ALIASES = {
  home: ['start', 'index'],
  bills: ['bill', 'electricity', 'rate', 'tariff', 'utility'],
  data: ['dataset', 'datasets', 'download', 'source', 'sources', 'public'],
  carbon: ['co2', 'emissions', 'intensity', 'clean'],
  grid: ['power', 'engineering', 'calculator', 'calculators'],
  learn: ['glossary', 'explainer', 'explainers', 'guide', 'guides', 'how'],
  about: ['who', 'why', 'maintainer', 'contact'],
  methods: ['method', 'how', 'works', 'validation', 'checked'],
  privacy: ['data', 'collect', 'tracking', 'cookies', 'analytics', 'personal'],
  accessibility: ['a11y', 'screen', 'reader', 'keyboard', 'contrast'],
  corrections: ['correction', 'wrong', 'mistake', 'fix', 'report'],
  changelog: ['change', 'changes', 'version', 'versions', 'released', 'history'],
  license: ['licence', 'copyright', 'reuse', 'cite', 'citation'],
  sources: ['source', 'publisher', 'publishers', 'where', 'from'],
  review: ['reviewed', 'status', 'validation', 'level', 'levels'],
  limits: ['limit', 'limitation', 'limitations', 'cannot', 'known', 'stale'],
  terms: ['term', 'use', 'conditions', 'disclaimer'],
  continuity: ['ledger', 'stale', 'late', 'upstream', 'dead', 'link'],
  developers: ['api', 'mcp', 'agent', 'server', 'json', 'feed', 'integrate'],
  security: ['vulnerability', 'disclosure', 'report', 'cve'],
  settings: ['preference', 'preferences', 'theme', 'units', 'zone'],
  report: ['problem', 'feedback', 'wrong', 'bug', 'complain'],
};

const GET_YOUR_DATA = {
  id: 'get-your-data', path: '/learn/get-your-data/',
  words: ['get', 'your', 'my', 'meter', 'data', 'download', 'interval', 'green', 'button', 'export', 'usage', 'utility', 'account', 'how'],
};

/**
 * @param {{t: (key: string) => string, explainers: Array<{id: string, title: string}>}} p
 * @returns {Array<{kind: 'page', id: string, title: string, url: string, words: string[], inputs: []}>}
 */
export function pageEntries({ t, explainers = [] }) {
  const words = (text, extra = []) => [...new Set([...String(text).toLowerCase().match(/[a-z0-9]+/g) ?? [], ...extra])];
  const page = (id, title, url, extra = []) => ({ kind: 'page', id, title, url, words: words(title, extra), inputs: [] });
  // Every page is named as the rail names it, except the problem report, which the rail never names: that
  // one takes the title of its own page.
  const named = (id, path) => page(id, t(id === 'report' ? 'report.title' : `nav.${id}`), path, ALIASES[id] ?? []);
  return [
    ...SECTIONS.map((s) => named(s.id, s.path)),
    ...TRUST_PAGES.map(([id, path]) => named(id, path)),
    page(GET_YOUR_DATA.id, t('getData.title'), GET_YOUR_DATA.path, GET_YOUR_DATA.words),
    ...explainers.map((e) => page(e.id, e.title, explainerPath(e.id))),
  ];
}
