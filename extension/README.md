# AI Chat Exporter (Firefox) - v1.3.1

Adds a small round download button (right side of the page) on claude.ai, chatgpt.com and gemini.google.com.
Click it and pick **PDF**, **Word**, **ZIP** or **Markdown**. Menu > **Options** controls what is included.

## Install (temporary - gone when Firefox closes)
1. Unzip this folder.
2. Open `about:debugging#/runtime/this-firefox` -> **Load Temporary Add-on** -> choose `manifest.json`.

## Install permanently (survives restarts) - free, stays private
Firefox only keeps add-ons that Mozilla has signed. "Unlisted" signing is automatic (minutes) and the add-on is NOT published.
1. Create a free account at https://addons.mozilla.org and open the Developer Hub -> **Submit a New Add-on**.
2. Choose **On your own** (unlisted), upload this zip, accept the defaults. Wait for the signed `.xpi`.
3. Download the `.xpi`, then in Firefox: `about:addons` -> gear icon -> **Install Add-on From File...**
Each new version needs a higher `version` number in `manifest.json` before you submit it again.
(Command-line alternative: `npx web-ext sign --channel=unlisted --api-key=... --api-secret=...` using keys from the Developer Hub.)

## What is read, and how
* **Claude / ChatGPT:** the full conversation is read from the site's own conversation data (same login session the
  page uses): every message, uploaded images, text files, pasted text, generated images and files. If that fails, the
  export falls back to scanning the page and starts with a red WARNING line giving the reason.
* **Gemini:** read from the page.
* Files are fetched in this order: the site's own data -> original/full-size URL -> canvas copy -> the page's Download
  button. Files you uploaded that cannot be saved appear as `[UPLOAD file_name.ext]` in the export.
* Claude does not expose uploaded PDF/DOCX originals; text you paste is written inline as `Pasted:`.
  ChatGPT's "Pasted text.txt" (long pastes) is shown the same way. Images are embedded; interface markup that ChatGPT
  puts in its replies is removed.

## Options (menu > Options, saved on this computer)
* Hide tool-call lines ("Ran 14 tool calls")
* Only keep each AI turn's final answer (Claude/ChatGPT)
* Shorten pasted text to the first N lines
* Date range: only messages sent between two dates (Claude and ChatGPT; Gemini shows no message dates)
* Export all / only the last N / from message number N onward (applied after the date range)
* Panel theme: Dark (default) / Match the site / Light - the panel uses the font and accent color of the site you are on
* Show a summary after each export (counts, files you still need to add, reasons)

## Troubleshooting
* Export starts with a red WARNING -> menu > **Copy debug info** and send it to the developer. It lists detected
  messages/attachments and (for Claude/ChatGPT) the field names the site returned. It includes short text snippets.
* A picture shows as `[UPLOAD ...]` with "blocked"/host in the summary -> the host may need adding to `permissions` in
  `manifest.json` (hosts are limited to Claude, ChatGPT, Gemini and their image/file servers).
* If a site changes its layout: the page-scan selectors are in the `ADAPTERS` block of `src/extractors.js`.
