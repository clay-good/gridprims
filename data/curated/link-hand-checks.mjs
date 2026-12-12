// Links the weekly check cannot reach and a person opened in a browser instead
// (platform/data-operations, "Outbound link checks"). Each records the answer the
// script gets, so a different answer (a real 404, a move) still reaches the issue,
// and the page the browser showed. A check lasts HAND_CHECK_DAYS; after that the
// link returns to the issue to be opened again.

export const HAND_CHECK_DAYS = 90;

const checked = '2026-12-12';

export default [
  // Answer 403: the site refuses an automated request.
  ['https://www.raponline.org/knowledge-center/electricity-regulation-in-the-us-a-guide-2/', 403, 'Electricity Regulation in the US'],
  ['https://catalyst.coop/pudl/', 403, 'The Public Utility Data Liberation (PUDL) Project'],
  ['https://roughlogic.com/', 403, 'Free Trade Calculators | Rough Logic'],
  ['https://www.rd.usda.gov/sites/default/files/UEP_Bulletin_1724E-152.pdf', 403, 'RUS Bulletin 1724E-152 (PDF)'],
  ['https://emp.lbl.gov/queues', 403, 'Queued Up: Characteristics of Power Plants Seeking Transmission Interconnection'],
  ['https://www.gridstatus.io/', 403, 'Grid Status'],
  ['https://rca.alaska.gov/', 403, 'Regulatory Commission of Alaska'],
  ['https://rca.alaska.gov/RCAWeb/RCALibrary/RCALibrary.aspx', 403, 'Regulatory Commission of Alaska - RCA Library'],
  ['https://rca.alaska.gov/RCAWeb/WhatsNew/PublicNoticesComments.aspx', 403, 'Regulatory Commission of Alaska - Public Notices Comments'],
  ['https://puc.colorado.gov/', 403, 'Public Utilities Commission'],
  ['https://puc.colorado.gov/participate', 403, 'How to Participate in a Proceeding'],
  ['https://www.maine.gov/mpuc/', 403, 'Maine Public Utilities Commission Homepage'],
  ['https://webpscxb.pscmaryland.com/DMS/home', 403, 'Case Search — DMS Portal — Maryland PSC'],
  ['https://www.mass.gov/orgs/department-of-public-utilities', 403, 'Department of Public Utilities | Mass.gov'],
  ['https://www.michigan.gov/mpsc', 403, 'Michigan Public Service Commission'],
  ['https://www.michigan.gov/mpsc/consumer/get-involved', 403, 'Get Involved'],
  ['https://efiling.web.commerce.state.mn.us/', 403, 'Home · eFiling'],
  ['https://www.psc.ms.gov/', 403, 'Mississippi Public Service Commission'],
  ['https://www.puc.nh.gov/', 403, 'Welcome | NH Public Utilities Commission'],
  ['https://www.puc.nh.gov/VirtualFileRoom/', 403, 'Virtual File Room'],
  ['https://www.puc.nh.gov/public-participation/filing-public-comments', 403, 'Filing Public Comments | NH Public Utilities Commission'],
  ['https://starw1.ncuc.gov/NCUC/page/Dockets/portal.aspx', 403, 'Dockets'],
  ['https://ripuc.ri.gov/', 403, 'Welcome | RIPUC'],
  ['https://www.tn.gov/tpuc.html', 403, 'Tennessee Public Utility Commission'],
  ['https://www.tn.gov/tpuc/agency/public-participation-/tpuc-online-public-comment-form.html', 403, 'TPUC Online Public Comment Form'],
  ['https://www.comed.com/smart-energy/my-green-power-connection/developers-contractors/smaller-generators', 403, 'Smaller Generators | ComEd'],
  ['https://www.pepco.com/smart-energy/my-green-power-connection/developers-contractors/technical-consideration/hosting-capacity-map', 403, 'Hosting Capacity Map | Pepco'],
  ['https://www.delmarva.com/smart-energy/my-green-power-connection/developers-contractors/technical-consideration/hosting-capacity-map', 403, 'Hosting Capacity Map | Delmarva'],
  ['https://www.atlanticcityelectric.com/smart-energy/my-green-power-connection/developers-contractors/technical-consideration/hosting-capacity-map', 403, 'Hosting Capacity Map | Atlantic City Electric'],
  ['https://www.bge.com/smart-energy/my-green-power-connection/developers-contractors/restricted-circuits-map', 403, 'Restricted Circuits Map | BGE'],
  ['https://www.duke-energy.com/business/products/renewables/generate-your-own/cluster-process', 403, 'Cluster Process - Generate Your Own'],
  // Answer 200 onto an interstitial (unblock.federalregister.gov, ShieldSquare).
  ['https://www.ecfr.gov/current/title-47/chapter-I/subchapter-A/part-1/subpart-J/section-1.1411', 200, 'eCFR :: 47 CFR 1.1411 -- Timeline for access to utility poles.'],
  ['https://www.ecfr.gov/current/title-47/chapter-I/subchapter-A/part-1/subpart-J/section-1.1402', 200, 'eCFR :: 47 CFR 1.1402 -- Definitions.'],
  ['https://www.federalregister.gov/documents/2013/12/05/2013-28515/small-generator-interconnection-agreements-and-procedures', 200, 'Federal Register :: Small Generator Interconnection Agreements and Procedures'],
  ['https://www.ecfr.gov/current/title-18/section-292.203', 200, 'eCFR :: 18 CFR 292.203 -- General requirements for qualification.'],
  ['https://www.ecfr.gov/current/title-18/section-292.204', 200, 'eCFR :: 18 CFR 292.204 -- Criteria for qualifying small power production facilities.'],
  ['https://www.ecfr.gov/current/title-18/section-292.207', 200, 'eCFR :: 18 CFR 292.207 -- Procedures for obtaining qualifying status.'],
  ['https://www.ecfr.gov/current/title-18/section-381.505', 200, 'eCFR :: 18 CFR 381.505 -- Certification of qualifying status'],
  ['https://www.ecfr.gov/current/title-18/section-131.80', 200, 'eCFR :: 18 CFR 131.80 -- FERC Form No. 556'],
  ['https://mn.gov/puc/get-involved/public-comments/', 200, 'Commenting in a PUC Docket / Public Utilities Commission'],
  // Answer 404 to a script only: a browser gets the page.
  ['https://puco.ohio.gov/', 404, 'Public Utilities Commission of Ohio | Ohio.gov'],
  // Answer 0: the check's runner gets no answer at all; a browser and a local curl get the page.
  ['https://psc.mt.gov/', 0, 'Public Service Commission Home Page'],
  ['https://psc.mt.gov/Documents-Proceedings/Public-Participation', 0, 'Public Participation'],
].map(([url, answer, page]) => ({ url, answer, page, checked }));
