# Build instructions

**There is no build step.** The extension is hand-written JavaScript, HTML and JSON in `extension/`. Nothing is
transpiled, concatenated, minified, bundled or generated, and the add-on contains **no third-party libraries**.
The add-on package is simply the contents of `extension/` zipped.

## Environment
* Any operating system. A `zip` command (or any tool that can create a .zip) is all that is needed to package it.
* Node.js 20+ is only needed for the optional tests and linter (`npm ci`), not for building.

## Package it
* Linux/macOS: `bash build.sh`  ->  `dist/chat-exporter-addon.zip`
* Any OS with Node: `npm ci && npm run build`  ->  `dist/ai_chat_exporter-<version>.zip`

Both produce a package whose **contents are identical, file for file,** to the one submitted to
addons.mozilla.org (the raw .zip bytes can differ because of timestamps).

## Check it
* `npm test`      runs the automated tests
* `npm run lint`  runs Mozilla's `web-ext lint` (0 errors, 0 warnings)

## Source package for Mozilla reviewers
`git archive --format=zip --output=source.zip HEAD`  (contains everything above, including this file and `build.sh`).
