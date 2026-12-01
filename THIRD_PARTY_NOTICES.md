# Third-party notices

ReadEz includes or depends on the following third-party software and data. Full license texts are in
each package (`node_modules/<package>/LICENSE`) or the files referenced below.

## Bundled code and data

| Component | License | Notes |
|---|---|---|
| [foliate-js](https://github.com/johnfactotum/foliate-js) | MIT | Vendored in `vendor/foliate-js/` (see its `LICENSE`) |
| [WordNet 3.1](https://wordnet.princeton.edu) | WordNet License (BSD-style) | Converted to `public/dict/`; license in `public/dict/LICENSE` |
| [pdf.js](https://github.com/mozilla/pdf.js) (`pdfjs-dist`) | Apache-2.0 | Includes CMaps and standard font data copied to `public/pdfjs/` at install |
| [StPageFlip](https://github.com/Nodlik/StPageFlip) (`page-flip`) | MIT | Page-curl engine |
| [Dexie.js](https://dexie.org), dexie-export-import, dexie-react-hooks | Apache-2.0 | IndexedDB |
| [mammoth](https://github.com/mwilliamson/mammoth.js) | BSD-2-Clause | DOCX → HTML |
| [React](https://react.dev), [zustand](https://github.com/pmndrs/zustand), [react-router](https://reactrouter.com) | MIT | |
| [shadcn/ui](https://ui.shadcn.com), [Radix UI](https://www.radix-ui.com), [lucide](https://lucide.dev), [sonner](https://sonner.emilkowal.ski), [vaul](https://vaul.emilkowal.ski) | MIT / ISC | UI components and icons |
| [Tailwind CSS](https://tailwindcss.com) | MIT | |

## Fonts (via Fontsource)

| Font | License |
|---|---|
| Geist, Geist Mono | SIL Open Font License 1.1 |
| Literata, Source Serif 4, Lora, EB Garamond, Merriweather, Inter | SIL Open Font License 1.1 |
| Atkinson Hyperlegible Next | SIL Open Font License 1.1 |
| OpenDyslexic | SIL Open Font License 1.1 |

## Content fetched at runtime

- [Standard Ebooks](https://standardebooks.org) — public-domain ebooks released under CC0; covers and texts are fetched only when a user browses or downloads them.
- [MyMemory](https://mymemory.translated.net) translations and [Wikipedia](https://www.wikipedia.org) summaries (CC BY-SA) are fetched on demand and shown with attribution.
