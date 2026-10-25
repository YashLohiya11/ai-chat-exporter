# Publishing on addons.mozilla.org (AMO)

## Private, signed copy for yourself ("unlisted") — recommended
1. Sign in at addons.mozilla.org → Developer Hub → **Submit a New Add-on** → **On your own**.
2. Upload the zip from `npm run build` (or `bash build.sh`). It is validated automatically (0 errors / 0 warnings).
3. "Do you use minifiers, bundlers or generators?" → **No** (hand-written, no build step). You may still upload a source
   package (`git archive --format=zip --output=source.zip HEAD`); `BUILD.md` and `build.sh` are included.
4. Download the signed `.xpi`. In Firefox: `about:addons` → gear → **Install Add-on From File…**.
5. To update: raise `version` in `extension/manifest.json`, rebuild, submit again as a **new version of the same add-on**.

**Never change `browser_specific_settings.gecko.id`.** It must be unique on AMO and identical for every update.

## Public listing
Choose **On this site** instead and fill in the listing (see [AMO-LISTING.md](AMO-LISTING.md)): name, summary,
description, categories, privacy policy, license and at least one screenshot. A person reviews it (can take days).
Do not put "Claude", "ChatGPT" or "Gemini" in the add-on's *name* (trademarks).

## Notes for the reviewer (paste in the "notes to reviewer" box)
> This extension has no build step: it is hand-written JavaScript/HTML/JSON with no minification, bundling, transpiling
> or third-party libraries. The add-on zip is the readable source; `BUILD.md`/`build.sh` recreate the identical file set.
>
> Purpose: exports the user's own chat from claude.ai, chatgpt.com and gemini.google.com to PDF/Word/ZIP/Markdown.
> Everything runs locally; no data is sent to any server controlled by the developer; no analytics or remote code.
> `data_collection_permissions` is "none".
>
> Permissions: host access is limited to those sites and the image/file servers they use, to download the user's own
> uploaded images and generated files with the user's logged-in session. `downloads` is used only to capture a download
> the page itself starts so the file can be included in the export. `storage` holds the user's saved options.
