# Contributing

Issues and pull requests are welcome.

## Reporting a problem
Websites change often. Please include:
* the site (Claude / ChatGPT / Gemini) and your Firefox version,
* what was wrong in the export (a screenshot or the red WARNING line helps),
* the output of **menu → Copy debug info** — it lists what the extension detected and the shape of the data the site
  returned. It contains short snippets of your chat, so read it first and remove anything private.

## Working on the code
* `npm ci`, then `npm test` and `npm run lint` must both pass.
* There is **no build step and there are no runtime libraries**; keep it that way (it keeps Mozilla's review simple).
* The page-scan selectors live in the `ADAPTERS` block of `extension/src/extractors.js`.
* Add a test in `tests/` for every fix. Tests use a small helper (`tests/helper.js`) and jsdom; there is no framework.
* Keep `extension/manifest.json`'s `version` and `CHANGELOG.md` in step when you release.

## Known `npm audit` notice
`npm audit` reports 3 "high" advisories that all trace to `node-forge` inside **web-ext**'s Android-debugging
dependency. It affects developer tooling only (this project never uses web-ext's Android features), nothing from it
ships in the add-on, and no patched release exists yet (the advisory covers every published version). Re-check
occasionally with `npm update web-ext`.
