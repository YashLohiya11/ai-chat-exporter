# AI Chat Exporter

A Firefox extension that exports your **Claude**, **ChatGPT** and **Gemini** conversations — with their images, files
and pasted text — to **PDF**, **Word (.docx)**, **ZIP** or **Markdown** in one click.

> Unofficial. Not affiliated with or endorsed by Anthropic, OpenAI or Google.

## Features

* One round button on the chat page. Pick PDF, Word, ZIP or Markdown.
* Every message in order, each labelled **User** or the AI, with headings, lists, tables and code kept.
* **Images** you uploaded and images the AI generated are embedded in the PDF and Word file.
* **ZIP** = the Word chat + `chat.md` + every image and file under the same names the chat mentions
  (handy for handing a whole conversation to another AI).
* Text you paste into a prompt is shown inline as `Pasted:`.
* Anything that cannot be saved is marked clearly: `[UPLOAD report.pdf]` for files *you* uploaded, "not available" for
  files the AI made.
* **Options** (menu → Options): last N messages / from message N, **date range**, hide tool-call lines, keep only
  final answers, shorten pasted text, dark / light / match-the-site panel.
* **Summary** after each export: what was saved and what you still need to add.
* Works with any language (Tamil, etc.). No data leaves your computer.

| Site | How the chat is read | Notes |
|---|---|---|
| Claude | the site's own conversation data (the page hides old messages), page scan as fallback | original PDF/DOCX uploads are not exposed → `[UPLOAD …]`; text files are rebuilt |
| ChatGPT | the site's own conversation data, page scan as fallback | uploaded and generated files/images downloaded |
| Gemini | the page | no message dates, so the date range is ignored |

If the data read fails, the export starts with a red **WARNING** line saying why.

## Install

**Try it (temporary, until Firefox closes)** — Firefox 140 or newer:

1. Download or clone this repository.
2. Open `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on** → choose `extension/manifest.json`.

**Keep it permanently** — Firefox only keeps add-ons that Mozilla has signed. "Unlisted" signing is free and
automatic; see [docs/PUBLISHING.md](docs/PUBLISHING.md).

## Use

Open a conversation, click the round button on the right, choose a format. For very long Claude chats the page is
scrolled automatically to read every message; leave the tab alone while it runs. Menu → **Copy debug info** helps
when something is missing (it contains short snippets of your chat — read it before sharing).

## Privacy

Everything runs locally. No analytics, no remote code, no developer servers. See [PRIVACY.md](PRIVACY.md).

## Development

```bash
npm ci            # installs jsdom (tests) and web-ext (lint/build)
npm test          # ~30 s; tests the page reader, both data readers, all output formats and the on-page UI
npm run lint      # Mozilla's web-ext lint
npm run build     # dist/ai_chat_exporter-<version>.zip
npm start         # runs Firefox with the extension loaded
```

```
extension/            the add-on (hand-written, no build step, no libraries)
  manifest.json       Manifest V2, minimum Firefox 140
  background.js       fetches files with your session, captures downloads, opens the PDF tab
  print.html/.js      turns the rendered chat into a PDF
  src/extractors.js   reads the chat page: messages, attachments, scrolling
  src/claude_api.js   reads a Claude conversation from its own data
  src/chatgpt_api.js  reads a ChatGPT conversation from its own data
  src/shared.js       markdown reader, date/range options
  src/render.js       builds HTML / Markdown / DOCX / ZIP (own ZIP writer)
  src/content.js      the on-page panel, options, summary
tests/                tests (no framework; `node tests/run.js`)
docs/                 architecture, publishing, store listing text
```

More in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [CONTRIBUTING.md](CONTRIBUTING.md).

## Limitations

* Claude and ChatGPT are read through their **undocumented web endpoints**, which can change without notice. When they
  do, the export falls back to scanning the page and says so. Use this for backing up your own conversations and
  respect each service's terms.
* The PDF is saved through Firefox's own PDF writer, which may ask you to confirm the location.
* Uploaded PDF/DOCX pages are not rendered inside the PDF; they are listed by name and included in the ZIP when the
  site lets the extension download them.

## License

[MIT](LICENSE)
