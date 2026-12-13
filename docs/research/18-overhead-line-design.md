# 18. Overhead line design: what the sources allow

Researched 2026-10-31 for `add-overhead-line-checks`; R.24-10-005 rechecked 2026-11-21; RUS 1728F-700 traced through the CFR 2026-12-03, its file host rechecked 2026-12-07, and the bulletin read 2026-12-12. **[V]** means checked on the primary page; **[U]** means not yet checked. A [U] fact the site relies on is in the unverified-claim register (`data/curated/claims.mjs`) and in the claims of the manifests that use it.

## Codes and their values

| Fact | Status | Where it is used |
|---|---|---|
| The NESC is IEEE C2-2023; C2-2028 is due August 1, 2027 | [V] | Limits text; rule ids cite it by number |
| IEEE owns the NESC's copyright and sells it, so we ship none of its values; users supply them | [V] | Template design: NESC values come from the user's file |
| Most states adopt the NESC | [V as reported by ATIS] | Background only |
| *ASTM v. Public.Resource.Org* (D.C. Cir. 2023) found noncommercial posting of incorporated standards fair use; IEEE was not a party | [V] | Background only; no NESC values ship |
| CPUC General Order 95 is law the CPUC wrote, so its values may be republished (*Georgia v. Public.Resource.Org*, 2020) | **[U, legal judgment]** | The `go95-clearances` dataset and `lines.midspan-clearance.check`; claim `go95-law-republishable` |
| GO 95 Table 1 (Rule 37) was last revised by D.17-12-024; Table 2 (Rule 38) by D.09-08-029 | [V] | `data/curated/go95/clearances.mjs` |
| Table 1 Column B gives 18 ft (Case 3, urban thoroughfares), 15 ft (Case 4, rural), 10 ft (Case 5, pedestrians only) for communication conductors; Column E gives 25 ft for supply at 750 V to 22.5 kV | [V]; footnote letters rechecked against the page in `data/curated/go95` | Midspan clearance check |
| Table 2 Cases 8 to 10 give 48 in. between communication and supply up to 7.5 kV, and 12 in. between communication lines, on the same pole and in adjoining midspans, with footnotes such as (k), (n), and (rr) allowing exceptions | [V] | Midspan clearance check |
| The GO 95 PDF is official, and the HTML may lag it | [V] | We read the PDF |
| R.24-10-005 is the CPUC's "Order Instituting Rulemaking to Consider Proposed Changes to General Order 95 to Modernize the Rules and Regulations Governing the Design and Construction of Overhead Electric and Communications Facilities in California" (ALJ Joanna Perez-Green; Commissioner Matthew Baker) | [V, CPUC docket card read 2026-11-21] | The GO 95 change watch; listed in `docs/research/06` for the weekly recheck |

## Methods

| Fact | Status | Where it is used |
|---|---|---|
| USDA RUS Bulletin 1724E-152 (July 30, 2003, RD-GD-2003-48) gives the parabolic sag `D = WS²/8Th`, the ruling-span ratio `D = Dr(S/Sr)²`, and the offset sag `Dx = D(1 − (2x/S)²)` | [V, full text read] | Midspan clearance method |
| It contains no worked numerical examples and no sag tables, so it cannot supply test fixtures | [V: no "example", "solution", or sag table in the document] | Why the tool's evidence is own-examples |
| It is a federal work (17 U.S.C. 105), reprints no IEEE or ASCE material, tells readers to buy the NESC, and cites the 2002 edition while saying to use the current one | [V] | Citation |
| RUS 1724E-150 and 1724E-153 cover pole strength and guys and anchors | [V] | Handoffs; pole loading stays out of scope |
| 7 CFR 1728.97(a)(21) incorporates "Bulletin 1728F-700, RUS Specification for Wood Poles, Stubs and Anchor Logs (April 18, 2022)" for §§ 1728.98 and 1728.202, and 7 CFR 1755.97(b)(13) incorporates the same April 18, 2022 bulletin for the telephone program | [V, eCFR read 2026-12-03, title 7 current to 2026-12-01] | Task 3.3a: which document to read, and its date |
| Neither part reprints any of it: § 1728.201 is the crossarm bulletin and § 1728.202 the inspection bulletin, and neither gives a pole length or class | [V, both sections read] | No pole dimensions are available as federal regulation text |
| § 1728.97(c) incorporates ANSI O5.2-2020 (glued laminated) and ANSI O5.3-2015 (crossarms), and no part of 1728 incorporates ANSI O5.1, the standard that holds wood pole dimensions by length and class | [V, the whole ANSI paragraph read] | ANSI sells O5.1, so its tables stay out, like the NESC's |
| The bulletin itself is published on USDA's guidance portal (`https://www.usda.gov/guidance-documents/electric/rus/specification-wood-poles-stubs-and-anchor-logs`, issued April 18, 2022), and that page's own Download link gives the direct file URL, `https://www.usda.gov/sites/default/files/guidance-documents/RUS%20Bulletin%201728f-700%20RUS%20Specification%20for%20Wood%20Poles%2C%20Stubs%20and%20Anchor%20Logs.pdf`. The portal page itself now loads in a browser, but that file URL answers a script with an Akamai 403 and serves the PDF to a browser as an attachment rather than a page, so its text is still unread | [V, portal page read and the file URL tried both ways 2026-12-07; 403 first seen 2026-12-03] | Task 3.3a: the by-hand download is still a person's step |
| The April 18, 2022 bulletin itself, read 2026-12-12 from the Internet Archive's capture of that same file URL (captured 2026-11-24; SHA-256 `781eb06215c018ad0919aa24619f6d6f9974dea1eab69bdff401a2d10e3a8d8b`; digitally signed by the Acting Administrator 2022-04-18, matching the date the CFR incorporates): Appendix A says its material requirements are "primarily based on" ANSI O5.1, and its Tables 3 to 7 restate O5.1's dimensions by species, a minimum circumference 6 ft from the butt for each class (H-6 to 10) and each length from 20 to 125 ft in 5 ft steps, with no notice of permission or copyright either way. It gives no setting depth: the tables' groundline column is "intended for use only when a definition of groundline is necessary" for the rules on scars and straightness | [V, the bulletin read in full] | Task 3.3a: the bulletin restates the table; see the next row |
| What the tool could take from it is nothing it lacks. Replacement sizing needs a length step and a setting depth, and the bulletin has no setting depth, so a shipped 5 ft step would compute nothing alone; the class circumferences matter only to pole loading, which the tool leaves to the pole owner. And whether O5.1's figures reprinted in a federal guidance document may be republished is a question the bulletin does not answer. So no default is added, and pole sizing stays with the user's rules | [V, by the row above and the tool's method] | `pole.length-step` and the setting-depth rules stay the user's |
| Before the bulletin was read: nothing public and republishable gave pole lengths and classes, and pole sizing stays with the user's own rules; what a downloaded copy would settle is only whether the bulletin restates a length-and-class table of its own instead of pointing at ANSI O5.1 | [V, by the three rows above] | `pole.length-step` and the setting-depth rules are read from the user's file, never shipped |
| The setting depth "10% of the pole's length plus 2 ft" appears only in utility standards, not in any federal or state source found | [V, searched] | Setting depth comes from the user's rules |
| Utility joint-use specifications (for example Chelan PUD's) give common practice such as 40 in. from supply to communication | [V on the documents captured for the sample file] | Only as cited example values in the sample standards file |

## Make-ready and the market

| Fact | Status | Where it is used |
|---|---|---|
| 47 CFR 1.1411 sets make-ready timelines and one-touch make-ready; 1.1402(p) and (q) define complex and simple make-ready by the risk of an outage or damage, with no limit on how many attachments may move | [V] | Context and handoffs; the FCC sets no clearances |
| BEAD make-ready is reported at up to $4.63 billion, with some owners quoting 18-month timelines | [U, reported figures] | Proposal only; not stated on the site |
| SPIDAcalc starts at $2,627 a year; O-Calc Pro, PLS-POLE, Katapult, and IKE are per seat and quote-gated | [V for SPIDAcalc] | Proposal only |
| No free browser tool for attachment placement was found, and one incomplete open-source pole-stress script | [V, searched] | Proposal only |
| Pole owners often require a PE-sealed pole loading report from the attacher | [V in Texas utility application forms] | The cannot-do entry for pole loading |
