# Changelog

## 1.3.1
* Unique add-on ID (required by addons.mozilla.org).

## 1.3.0
* Dark panel by default, using the font of the site you are on and a per-site accent color.
* New option "Panel theme": Dark / Match the site / Light.

## 1.2.0
* ChatGPT: generated images sent as attachments are embedded as images; file names tidied; the same file is saved once.
* ChatGPT: interface markup in replies (`<box>`, `<AsyncImage>`, `<WritingBlock>` ...) removed, keeping the text.
* Tables no longer show `**` markers. ChatGPT's "Pasted text.txt" is shown inline as `Pasted:`.
* New option: export only messages between two dates (Claude and ChatGPT).

## 1.1.0
* ChatGPT: reads the conversation from the site's own data instead of the page, with a page-scan fallback.
* Options panel (hide tool-call lines, final answers only, shorten pasted text, message range).
* Summary after each export. Host permissions narrowed; ready for Mozilla signing.

## 1.0.0
* Export Claude, ChatGPT and Gemini chats to PDF, Word, ZIP and Markdown with images and files.
* Claude: reads the whole conversation from the site's own data (the page hides old messages).
* Text you paste into Claude is shown inline as `Pasted:`. Uploaded files that cannot be saved appear as `[UPLOAD name]`.
* Own ZIP writer, so Word and ZIP files build reliably inside Firefox.
