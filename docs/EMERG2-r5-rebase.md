# EMERG2 r5 rebase onto SMALLFIX1 r2

Base: SMALLFIX1 r2 156d7772087a4662b435c5e4ea3a9b1a5d98086b.
Previous EMERG2: f09296c025e584eb5a38ce3b9751083f3afaac1f on wip/EMERG2, unchanged.

- scripts/qa/kidcash1a.py: kept SMALLFIX1 require_bank_stable for both the wall and phone checks.
- scripts/release-manifest.json: kept SMALLFIX1 as the previous release and the union of used release names from both branches.
- sheet-index.html and version.json: stamped EMERG2R5.
- month.html: SMALLFIX1 IL-197 occurrence matching and the away-filter.js SMALLFIX1 reference are retained; EMERG2 changes only asset references.
- private-feed.js: byte-identical to EMERG2 r4, including the IL-198 sequence guard.
- scripts/qa/cachebust-h1.test.mjs: expected prism-face.js release updated from EMERG2R3 to EMERG2R5.
