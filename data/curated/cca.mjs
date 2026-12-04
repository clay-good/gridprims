// California's community choice aggregators and the counties they say they serve
// (add-household-bill-check 1.3, "a CCA-served ZIP flag from public CCA service-area lists").
//
// Why counties and not ZIPs. A CCA's membership is by city, and no public dataset maps CCA members to ZIP
// codes: EIA-861's service-territory table lists one of the 25, because CCAs report as energy-only; the
// CPUC's own status report gives each CCA's utility, launch date and load but no member jurisdictions; and
// the one body that publishes service areas for all of them is a trade association, which pipeline/lib/
// curated.mjs refuses as a secondary source. What each CCA does publish, on its own site, is the counties or
// the cities it serves. So a ZIP's counties, which the published lookup shards already give, are matched
// against the counties each CCA names, and the answer names the CCA and says membership is by city. A county
// is recorded here only where the source itself names that county; where a CCA names cities only, it is in
// JURISDICTION_ONLY instead, with the cities it names, and nothing is inferred from a city to a county.

export const CHECKED = '2026-12-03';

const CAP = 'data/curated/captures/cca';

/** The CPUC's own report, the source for which CCAs served load and in whose utility's territory. */
export const CPUC_2024 = {
  type: 'regulator', publisher: 'California Public Utilities Commission',
  title: '2024 Status Report on Community Choice Aggregation and Electric Service Provider Formation',
  url: 'https://www.cpuc.ca.gov/-/media/cpuc-website/divisions/energy-division/documents/community-choice-aggregation-and-direct-access/2024-status-report-on-community-choice-aggregation-formation.pdf',
  retrieved: '2026-12-03', capture: `${CAP}/cpuc-2024-cca-status-report.txt`, sha256: '17545aacc9a8b8842dddfe4fad4c9edcc4d76ccb60e57e0d42e59e4d26380fff',
  note: 'Table 3, "CCAs Serving Load in 2024". The capture is the report read with pdftotext; the PDF itself is 307,910 bytes, SHA-256 d6e19c1fbcf1ce38a94f9d547c05d22cd31b1f955925888bf3cd2414ef912156.',
};

/** Each CCA's own service-area page, read in a browser because every one of them refuses a scripted fetch. */
export const SOURCES = {
  ava: { publisher: 'Ava Community Energy', url: 'https://avaenergy.org/community/who-we-serve/', capture: `${CAP}/ava-who-we-serve.txt`, sha256: '755fe126c669ab452266e412dd0e99cbe4376b2ecabe2a802891d0749515d3af' },
  mce: { publisher: 'MCE (Marin Clean Energy)', url: 'https://mcecleanenergy.org/areas-we-serve/', capture: `${CAP}/mce-areas-we-serve.txt`, sha256: 'c644b29446caba08557b1d34ad67e862d5316656fe223d075c21481322f03de9' },
  westlight: { publisher: 'WestLight Energy (formerly Peninsula Clean Energy)', url: 'https://www.westlightenergy.org/about-us/', capture: `${CAP}/westlight-about.txt`, sha256: '2c034c120598fce0005ffacfc52c4572fddc6cc284ce463f8ef0db4b45af88d5' },
  rcea: { publisher: 'Redwood Coast Energy Authority', url: 'https://redwoodenergy.org/', capture: `${CAP}/rcea-home.txt`, sha256: '0e553bd03a03fe2cb23e01796af8c58c9413447d331694a4ad6862992c369275' },
  svce: { publisher: 'Silicon Valley Clean Energy', url: 'https://www.svcleanenergy.org/about/', capture: `${CAP}/svce-about.txt`, sha256: 'b542e64165e8f85c56ce6b4365ba92764fbc480ac5b0f3c323ddd92b7f7b531a' },
  scp: { publisher: 'Sonoma Clean Power', url: 'https://sonomacleanpower.org/who-we-are', capture: `${CAP}/scp-who-we-are.txt`, sha256: '0e59feaf8ccccca544cd767f332615536fc4e7fe6cd9016d68bfc257ea25cf1c' },
  vce: { publisher: 'Valley Clean Energy', url: 'https://valleycleanenergy.org/', capture: `${CAP}/vce-home.txt`, sha256: '4c2d6a55c2df390c13639556259021c79731140ca9b398b22b211bb5726e5e95' },
  threece: { publisher: 'Central Coast Community Energy (3CE)', url: 'https://3cenergy.org/about-us/', capture: `${CAP}/3ce-about.txt`, sha256: '97e4637ee62d2ecaddab8e45b94515fb93eab15632b88323323ad17e0494f693' },
  cpa: { publisher: 'Clean Power Alliance', url: 'https://cleanpoweralliance.org/residential-rate/', capture: `${CAP}/cpa-residential-rate.txt`, sha256: 'c2dc32ec43bda4db1b95f457eadd9ebc5d5bbacdae71625a26bf67a1f7a4dfa5' },
  ocpa: { publisher: 'Orange County Power Authority', url: 'https://www.ocpower.org/', capture: `${CAP}/ocpa-home.txt`, sha256: '2fa740d24d346052f05d1592e98af4573b6f88c1e4fbced151fef7933c67e3c0' },
  cea: { publisher: 'Clean Energy Alliance', url: 'https://thecleanenergyalliance.org/', capture: `${CAP}/cea-home.txt`, sha256: 'ae25c1af2520cf52c3ccb42f6310e2dd66700ccd3a8e65a24f67354b4a33486f' },
  sdcp: { publisher: 'San Diego Community Power', url: 'https://sdcommunitypower.org/about/', capture: `${CAP}/sdcp-about.txt`, sha256: '3834e36f7a949c70456c24761be07c1425eacbeba3fa36260ceac32f4089cb4a' },
};

/**
 * The CCAs whose own page names the counties they serve, keyed to those counties' FIPS codes. `says` is the
 * page's own words about its service area; `members` is what the page says about how many jurisdictions it
 * covers, since a county is never served whole.
 */
export default [
  {
    id: 'ava', name: 'Ava Community Energy', utility: 'PG&E', launched: '2018-06-01', source: 'ava',
    counties: [['06001', 'Alameda County'], ['06077', 'San Joaquin County']],
    says: 'the default electricity provider for residents, businesses, and municipal accounts in most of Alameda County and San Joaquin County',
    members: 'Albany, Berkeley, Dublin, Emeryville, Fremont, Hayward, Lathrop, Livermore, Newark, Oakland, Piedmont, Pleasanton, San Leandro, Stockton, Tracy, Union City, and the unincorporated parts of both counties',
  },
  {
    id: 'mce', name: 'MCE (Marin Clean Energy)', utility: 'PG&E', launched: '2010-05-01', source: 'mce',
    counties: [['06013', 'Contra Costa County'], ['06041', 'Marin County'], ['06055', 'Napa County'], ['06095', 'Solano County']],
    says: 'serves 38 communities across four Bay Area counties: Contra Costa, Marin, Napa, and Solano',
    members: '38 member communities, which the page lists one by one',
  },
  {
    id: 'westlight', name: 'WestLight Energy, the CPUC\'s Peninsula Clean Energy', utility: 'PG&E', launched: '2016-10-01', source: 'westlight',
    counties: [['06081', 'San Mateo County']],
    says: 'We proudly serve San Mateo County and Los Banos',
    members: 'San Mateo County and the city of Los Banos; the page names no county for Los Banos, so only San Mateo County is recorded here',
  },
  {
    id: 'rcea', name: 'Redwood Coast Energy Authority', utility: 'PG&E', launched: '2017-05-01', source: 'rcea',
    counties: [['06023', 'Humboldt County']],
    says: 'We administer Humboldt County\'s Community Choice Energy program',
    members: 'the page names no jurisdictions apart from the county',
  },
  {
    id: 'svce', name: 'Silicon Valley Clean Energy', utility: 'PG&E', launched: '2017-04-01', source: 'svce',
    counties: [['06085', 'Santa Clara County']],
    says: 'provides clean electricity for 96% of residents and businesses across 13 Silicon Valley communities … formed as a Joint Powers Agency by communities in Santa Clara County',
    members: '13 communities, founded by Sunnyvale, Mountain View, Cupertino and the County of Santa Clara',
  },
  {
    id: 'scp', name: 'Sonoma Clean Power', utility: 'PG&E', launched: '2014-05-01', source: 'scp',
    counties: [['06097', 'Sonoma County'], ['06045', 'Mendocino County']],
    says: 'SCP replaced PG&E\'s power sources for electric customers in Sonoma and Mendocino County',
    members: 'the Counties of Mendocino and Sonoma and the Cities of Cotati, Cloverdale, Fort Bragg, Petaluma, Point Arena, Rohnert Park, Santa Rosa, Sebastopol, Sonoma, Willits and Windsor',
  },
  {
    id: 'vce', name: 'Valley Clean Energy', utility: 'PG&E', launched: '2018-06-01', source: 'vce',
    counties: [['06113', 'Yolo County']],
    says: 'the locally governed not-for-profit electricity provider for Davis, Woodland, Winters, and unincorporated Yolo County',
    members: 'Davis, Woodland, Winters, and unincorporated Yolo County',
  },
  {
    id: '3ce', name: 'Central Coast Community Energy (3CE)', utility: 'PG&E and SCE', launched: '2018-03-01', source: 'threece',
    counties: [['06053', 'Monterey County'], ['06069', 'San Benito County'], ['06079', 'San Luis Obispo County'], ['06087', 'Santa Cruz County'], ['06083', 'Santa Barbara County']],
    says: 'customers throughout Monterey, San Benito, San Luis Obispo, Santa Cruz, and Santa Barbara counties',
    members: 'the page names no jurisdictions apart from the five counties',
  },
  {
    id: 'cpa', name: 'Clean Power Alliance', utility: 'SCE', launched: '2019-02-01', source: 'cpa',
    counties: [['06037', 'Los Angeles County'], ['06111', 'Ventura County']],
    says: 'rate schedules by member community, including Los Angeles County – unincorporated and Ventura County – unincorporated',
    members: '38 member communities, from Agoura Hills and Alhambra to Whittier, with La Cañada Flintridge, Lynwood and Port Hueneme joining in 2025',
  },
  {
    id: 'ocpa', name: 'Orange County Power Authority', utility: 'SCE and SDG&E', launched: '2022-04-01', source: 'ocpa',
    counties: [['06059', 'Orange County']],
    says: 'Orange County Power Authority … CELEBRATING OUR MEMBER COMMUNITIES: Buena Park, Fullerton, Irvine',
    members: 'Buena Park, Fullerton and Irvine; the county is the one the agency names itself',
  },
  {
    id: 'sdcp', name: 'San Diego Community Power', utility: 'SDG&E', launched: '2021-03-01', source: 'sdcp',
    counties: [['06073', 'San Diego County']],
    says: 'nearly 1 million customers across six cities and the unincorporated communities of San Diego County',
    members: 'six cities and the unincorporated communities of San Diego County',
  },
];

/**
 * The rest of the CCAs the CPUC's 2024 report lists as serving load. Each names cities, not counties, or could
 * not be read at all, so none is matched to a ZIP: they are shown to a California visitor as a list to read.
 */
export const JURISDICTION_ONLY = [
  { name: 'Clean Energy Alliance', utility: 'SDG&E', where: 'the cities of Carlsbad, Del Mar, Escondido, Oceanside, San Marcos, Solana Beach and Vista', source: 'cea' },
  { name: 'Clean Power San Francisco (CleanPowerSF)', utility: 'PG&E', where: 'the jurisdiction in its name', source: null },
  { name: 'King City Community Power', utility: 'PG&E', where: 'the jurisdiction in its name', source: null },
  { name: 'San Jose Clean Energy', utility: 'PG&E', where: 'the jurisdiction in its name', source: null },
  { name: 'Apple Valley Choice Energy', utility: 'SCE', where: 'the jurisdiction in its name', source: null },
  { name: 'Lancaster Choice Energy', utility: 'SCE', where: 'the jurisdiction in its name', source: null },
  { name: 'Pico Rivera Municipal Energy', utility: 'SCE', where: 'the jurisdiction in its name', source: null },
  { name: 'Pomona Choice Energy', utility: 'SCE', where: 'the jurisdiction in its name', source: null },
  { name: 'Rancho Mirage Energy Authority', utility: 'SCE', where: 'the jurisdiction in its name', source: null },
  { name: 'San Jacinto Power', utility: 'SCE', where: 'the jurisdiction in its name', source: null },
  { name: 'Santa Barbara Clean Energy', utility: 'SCE', where: 'the jurisdiction in its name', source: null },
  { name: 'Energy for Palmdale\'s Independent Choice (EPIC)', utility: 'SCE', where: 'the jurisdiction in its name', source: null },
  { name: 'Desert Community Energy', utility: 'SCE', where: 'a service area its site did not state', source: null },
  { name: 'Pioneer Community Energy', utility: 'PG&E', where: 'a service area its site would not serve: the site answered a request with a bot check', source: null },
];
