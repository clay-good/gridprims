# Contributing to gridprims

Thank you for helping. `npm run check` enforces the rules below, except where a section says otherwise, so a contribution that passes it publishes on the next build.

## Facts we keep by hand

Hand-kept records live in folders under `data/curated/`: large-load tariff terms in `large-load-tariffs/`, interconnection screens in `interconnect/`, and the others `verify/gates/curated.mjs` lists. Every field needs:

- **A primary source**: the commission order, the filed tariff sheet, the regulator's or publisher's own page. News articles, vendor pages, and compilations we may not reuse are refused.
- **A stored capture**: the page's text or PDF committed under `data/curated/captures/`, with its SHA-256 recorded beside the source, so the citation survives the page moving.
- **Two independent sources for anything disputable**, such as a threshold or a percentage. The check fails a field with only one, unless the second is recorded as unreachable; then the field publishes labeled single-source.

`pipeline/lib/curated.mjs` holds the rules. Data guides and glossary entries have their own gates in `verify/gates/`.

## Say if you have a conflict of interest

Every record asks: *Are you employed by, paid by, or representing any party this record concerns?* Answer `none` or name the affiliation. A disclosed affiliation does not block anything; the sources still decide.

## No personal data

Never include meter files, account numbers, meter identifiers such as an ESIID, addresses, or screenshots of an account. Type the values you need by hand. The check refuses what looks like personal data.

## Large changes

A change touching more than 20 records or 500 lines must be one batch, labeled bulk in `data/curated/facts/_batch.json`, saying how you verified it. It must not mix a data refresh with an edit to a published number. No gate runs this rule yet (`checkBulk` in `pipeline/lib/curated.mjs`), so a maintainer checks it.

## Code

There are no packages to install. `npm test` and `npm run check` must pass, and every new general-purpose module needs an entry in `docs/own-implementations.md`. Commit messages follow Conventional Commits.

## First pull request from a fork

GitHub holds workflows from a first-time contributor's fork until a maintainer approves them. That is the host's behavior. It affects only that contributor's checks, never the scheduled pipeline or anything that publishes, and fork pull requests never receive a secret.
