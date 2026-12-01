<div align="center">

<img src="public/icons/icon-192.png" width="96" height="96" alt="ReadEz logo" />

# ReadEz

**A beautiful, private book reader that runs in your browser.**
Real page curls, an offline dictionary, deep customisation — and your books never leave your device.

[![License: MIT](https://img.shields.io/badge/License-MIT-2A63E6.svg)](LICENSE)
[![Made with React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)](https://react.dev)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-34c759.svg)](CONTRIBUTING.md)

[**Open ReadEz →**](https://readez-khaki.vercel.app) · [Architecture](docs/ARCHITECTURE.md) · [Contributing](CONTRIBUTING.md)

<img src="docs/screenshots/page-curl.jpg" alt="ReadEz showing a two-page spread with a page curling mid-turn" width="900" />

</div>

---

## Why ReadEz?

Most e-book readers either lock your books into an account or feel like a document viewer.
ReadEz aims for the feel of a real book — and stays out of your way:

- 📖 **Turns pages like paper** — a physical page curl you can drag with your mouse, finger or trackpad, plus *Slide* and *None* modes.
- 🔒 **No account, no upload** — books are stored in your browser (IndexedDB) on your own device. Nothing is sent to a server.
- 📚 **Opens almost anything** — EPUB, PDF, MOBI, AZW3, FB2, CBZ comics, DOCX, Markdown, HTML and plain text.
- 🪄 **PDFs become real books** — *Flowing text* mode rebuilds a PDF into reflowable chapters (keeping its diagrams), so fonts, spacing and dark mode work on PDFs too.
- 📴 **Works offline** — installable as an app; includes a full offline English dictionary.

## Features

| | |
|---|---|
| **Reading** | Realistic page curl · two-page spreads on wide screens · single page on phones · trackpad swipe & pinch · keyboard shortcuts · bookmarks · highlights in 4 colours with notes · in-book search · table of contents |
| **Look & feel** | Light / Sepia / Dark / Auto · page darkness & text contrast sliders · custom page & text colours · night light · 10 bundled fonts + upload your own · size, weight, line/letter/word/paragraph spacing, margins, justification, hyphenation |
| **Presets** | Classic print, Comfort, Compact, Night owl, Dyslexia friendly, Large print — or save your own. Every book can have its own look. |
| **Understanding** | Offline dictionary (WordNet 3.1, ~147k words) with lemmatisation · translate (25+ languages) · Wikipedia lookups · footnote & link previews · **X-ray** of recurring names and places |
| **Focus** | Bionic reading · line-focus ruler · hands-free auto page turn |
| **Learning** | Vocabulary builder with the original sentence · spaced-repetition flashcards |
| **Habits** | Reading time, streaks, daily & yearly goals · personal reading speed → "time left in chapter" |
| **Library** | Shelves, tags, series, ratings & reviews · metadata and cover editor · sort & search |
| **Discover** | One-tap free classics from [Standard Ebooks](https://standardebooks.org) · any OPDS catalog (e.g. your Calibre server) |
| **Share** | Export highlights to Markdown/PDF · turn a passage into a quote card image |
| **Your data** | Installable PWA · offline · persistent storage · one-file backup & restore to move devices |

## Screenshots

<table>
  <tr>
    <td><img src="docs/screenshots/library.jpg" alt="Library with Continue reading" /></td>
    <td><img src="docs/screenshots/dictionary.jpg" alt="Offline dictionary popover" /></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/appearance-dark.jpg" alt="Appearance panel in dark mode" /></td>
    <td><img src="docs/screenshots/discover.jpg" alt="Discover free books" /></td>
  </tr>
</table>

<p align="center"><img src="docs/screenshots/mobile.jpg" alt="ReadEz on phones: library, reader and stats" width="640" /></p>

## Supported formats

| Format | How it's read |
|---|---|
| EPUB 2/3, MOBI, AZW3 (KF8), FB2, FBZ | [foliate-js](https://github.com/johnfactotum/foliate-js) parsers → ReadEz paginator |
| PDF | [pdf.js](https://mozilla.github.io/pdf.js/) — *Original pages* or *Flowing text* (reflowed) |
| CBZ comics, fixed-layout EPUB | One page per image, scaled to fit |
| DOCX | [mammoth](https://github.com/mwilliamson/mammoth.js) → HTML chapters |
| Markdown, HTML, TXT | Built-in converters, chapters detected from headings |

DRM-protected books (e.g. from Kindle or Adobe) can't be opened — remove DRM only where you're legally allowed to.

## Quick start

```bash
git clone https://github.com/NachiketPatil26/readez.git
cd readez
pnpm install        # also copies pdf.js runtime assets into public/pdfjs
pnpm dev            # http://localhost:1420
```

| Command | What it does |
|---|---|
| `pnpm dev` | Dev server with hot reload (includes a CORS proxy for the Discover tab) |
| `pnpm build` | Type-check and build to `dist/` |
| `pnpm preview` | Serve the production build locally |
| `pnpm test` | Unit tests (Vitest) |
| `pnpm lint` | Lint (oxlint) |
| `pnpm build:dict <wordnet-dict-dir>` | Rebuild the offline dictionary from WordNet 3.1 |

Requirements: Node 22+ and pnpm 10+.

### Deploy your own

ReadEz is a static site plus one tiny edge function, so any static host works. On Vercel:

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FNachiketPatil26%2Freadez)

The framework preset is detected automatically (Vite). `api/proxy.ts` lets the Discover tab download books from sites that don't send CORS headers; it only allows Standard Ebooks and Project Gutenberg.

## How it works

ReadEz is a single-page React app. Book files are parsed in the browser, laid out into pages with CSS multi-column layout, and animated with a page-curl engine. Everything you own — books, progress, notes, settings — lives in IndexedDB.

```mermaid
flowchart LR
  F[Book file] --> D{Detect format}
  D -->|EPUB/MOBI/FB2/CBZ| FJ[foliate-js]
  D -->|PDF| PJ[pdf.js]
  D -->|DOCX/MD/TXT/HTML| TX[Text converters]
  PJ -->|Flowing text| RF[PDF → chapters]
  FJ --> RE[Reflow engine]
  TX --> RE
  RF --> RE
  PJ -->|Original pages| PE[PDF engine]
  RE --> FB[FlipBook · page curl]
  PE --> FB
  FB --> UI[Reader UI]
  UI <--> DB[(IndexedDB)]
```

Read the full [architecture guide](docs/ARCHITECTURE.md) for the page model, pagination, the PDF reflow pipeline, storage and offline support.

## Privacy

- No accounts, analytics or tracking.
- Books and reading data stay in your browser's IndexedDB on your device.
- Only **you** trigger network requests: Discover downloads, translations (MyMemory — only the selected text) and Wikipedia lookups.

## Roadmap

- [ ] Optional sign-in to sync your library across devices
- [ ] Read-aloud (text-to-speech) with sentence highlighting
- [ ] More dictionary languages
- [ ] Scroll mode as an alternative to pages
- [ ] Annotations import from Kindle / Kobo

Have an idea? [Open an issue](https://github.com/NachiketPatil26/readez/issues/new/choose).

## Contributing

Contributions of all sizes are welcome — bug reports, docs, translations and code.
Start with [CONTRIBUTING.md](CONTRIBUTING.md) and please follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Acknowledgements

ReadEz stands on the shoulders of wonderful open-source projects: [foliate-js](https://github.com/johnfactotum/foliate-js), [pdf.js](https://github.com/mozilla/pdf.js), [StPageFlip](https://github.com/Nodlik/StPageFlip), [Dexie](https://dexie.org), [shadcn/ui](https://ui.shadcn.com), [WordNet](https://wordnet.princeton.edu) and the type designers behind Literata, Geist and the other bundled fonts.
Free books in Discover come from [Standard Ebooks](https://standardebooks.org). See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for licenses.

## License

[MIT](LICENSE) © Nachiket Patil and ReadEz contributors.
