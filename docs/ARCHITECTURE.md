# How it works

```
 chat page ──► collector ──► neutral conversation ──► renderer ──► file
 (Claude / ChatGPT / Gemini)   (messages, assets)     (PDF/DOCX/ZIP/MD)
```

## Collectors (`extension/src/`)
Each collector returns the same **neutral conversation object**:
`{ meta, messages: [{ role, blocks, attachments }], assets: [{ kind, origin, name, blob, status, reason }] }`.

* `claude_api.js` / `chatgpt_api.js` read the conversation from the site's own JSON (same login session as the page),
  follow the branch the page shows, rebuild markdown into blocks and download uploaded/generated files.
* `extractors.js` is the **page-scan fallback** and the only collector for Gemini. Claude removes messages that are
  scrolled away, so `scanMessages()` scrolls through the chat and reads each message while it is on screen.
* If a data read fails, `content.js` falls back to the page scan and puts a red WARNING with the reason into the export.
  A date range that matches nothing is the one error that does **not** fall back.

## Getting files (`content.js`, `background.js`)
In order, stopping at the first that works: the site's own data → the original/full-size URL → a canvas copy of the
image on screen → clicking the page's own Download button and capturing that download.
Requests to the site you are on are made from the page itself (what the site's scripts do); other hosts go through the
background script. Files you uploaded that cannot be saved become `[UPLOAD name]`.

## Renderers (`render.js`)
HTML (for the PDF), Markdown, DOCX and ZIP. DOCX and ZIP are written by a small hand-made, stored ZIP writer — a ZIP
library was tried first and stalled inside Firefox. The PDF is the rendered HTML saved with `tabs.saveAsPDF` from
`print.html`.

## Options (`shared.js`, `content.js`)
Stored in `browser.storage.local`: message range, date range, hide tool lines, final answers only, shorten pasted
text, summary on/off, panel theme. Range/date filters run before files are downloaded, so excluded messages cost nothing.

## Tests
`tests/` loads the real extension scripts into jsdom with mocked servers: page reader, scrolling, both collectors,
every output format (re-opened and checksum-verified), and the on-page UI.
