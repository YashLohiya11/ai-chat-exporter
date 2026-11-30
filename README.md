# AI Chat Exporter

A Firefox add-on that saves Claude, ChatGPT and Gemini conversations as PDF, Word (.docx), ZIP or Markdown, with the
images and files from the chat included.

**[Install from Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/ai-chat-exporter-pdf-word-zip/)**
· [Changelog](CHANGELOG.md) · [Privacy](PRIVACY.md)

> Unofficial. Not affiliated with or endorsed by Anthropic, OpenAI or Google.

## What it does

Open a conversation, click the round button on the right edge of the page and pick a format.

- Every message is exported in order and labelled as yours or the AI's. Headings, lists, tables and code blocks are
  kept.
- Images you uploaded and images the AI generated are embedded in the PDF and Word file.
- The ZIP holds the Word file, a `chat.md` copy and every image and file from the chat, saved under the names the
  chat uses. This is useful for handing a whole conversation to another AI tool.
- Text pasted into a prompt shows up inline as `Pasted:`.
- Anything that can't be saved is marked: `[UPLOAD report.pdf]` for a file you uploaded, "not available" for a file
  the AI made.
- Options let you export the last N messages, start from message N, pick a date range, hide tool-call lines, keep
  only final answers, shorten pasted text, and switch the panel between dark, light and the site's own theme.
- After each export a short summary lists what was saved and what you still need to add by hand.

Everything runs in your browser. There are no analytics, no remote code and no servers of mine involved.

## How each site is read

| Site | Source | Notes |
|---|---|---|
| Claude | The site's own conversation data (the page hides older messages), with a page scan as fallback | Original PDF/DOCX uploads aren't exposed, so they appear as `[UPLOAD …]`. Text files are rebuilt. |
| ChatGPT | The site's own conversation data, with a page scan as fallback | Uploaded and generated files and images are downloaded. |
| Gemini | The page | Messages have no dates, so the date range option is ignored. |

If reading the conversation data fails, the export opens with a red **WARNING** line that says why.

## How it's built

- Plain JavaScript, Manifest V2, no frameworks and no bundled libraries. The extension folder is loaded as-is.
- Word files are written directly as Office Open XML, and ZIP files come from a small ZIP writer (with CRC-32) in
  `render.js`, so both build reliably inside Firefox without third-party code.
- PDFs go through Firefox's own print-to-PDF from a rendered page (`print.html`).
- Tests run on Node with jsdom and cover the page reader, both API readers, every output format and the on-page
  panel.
- GitHub Actions runs the tests, Mozilla's `web-ext lint` and a build on every push. Pushing a version tag builds the
  add-on and attaches it to a GitHub release.

```
extension/
  manifest.json       Manifest V2, Firefox 140+
  background.js       fetches files with your session, captures downloads, opens the PDF tab
  print.html/.js      turns the rendered chat into a PDF
  src/extractors.js   reads the chat page: messages, attachments, scrolling
  src/claude_api.js   reads a Claude conversation from its own data
  src/chatgpt_api.js  reads a ChatGPT conversation from its own data
  src/shared.js       markdown reader, date and range options
  src/render.js       builds HTML, Markdown, DOCX and ZIP
  src/content.js      the on-page panel, options and summary
tests/                tests (no framework: node tests/run.js)
docs/                 architecture, publishing and store listing notes
```

More detail in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Running it from source

Needs Node 20+ and Firefox 140 or newer.

```bash
npm ci            # installs jsdom (tests) and web-ext (lint and build)
npm test          # runs the test suite
npm run lint      # Mozilla's web-ext lint
npm run build     # writes dist/ai_chat_exporter-<version>.zip
npm start         # opens Firefox with the extension loaded
```

To load it by hand, open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on** and pick
`extension/manifest.json`. It stays loaded until Firefox closes. Signing and publishing steps are in
[docs/PUBLISHING.md](docs/PUBLISHING.md).

For very long Claude chats the page is scrolled automatically to reach every message, so leave the tab alone while
it runs. Menu → **Copy debug info** helps when something is missing. It includes short snippets of your chat, so read
it before sharing.

## Limitations

- Claude and ChatGPT are read through their undocumented web endpoints, which can change without notice. When that
  happens the export falls back to scanning the page and says so.
- Firefox's PDF writer may ask you to confirm where to save the file.
- Pages of uploaded PDF and DOCX files aren't drawn inside the exported PDF. They're listed by name and included in
  the ZIP when the site allows the download.

Use it to back up your own conversations and follow each service's terms.

## Contributing

Bug reports are welcome through the issue template. See [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull
request.

## License

[MIT](LICENSE)

---

Built by [Yash Lohiya](https://yashlohiya11.github.io).
