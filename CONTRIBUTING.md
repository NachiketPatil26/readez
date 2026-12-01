# Contributing to ReadEz

Thanks for helping make ReadEz better! Bug reports, ideas, docs, translations and code are all welcome.

## Ground rules

- Be kind — see the [Code of Conduct](CODE_OF_CONDUCT.md).
- For anything bigger than a small fix, **open an issue first** so we can agree on the approach.
- Keep ReadEz private by default: no analytics, no tracking, no sending book content anywhere unless the user explicitly asks (e.g. translate).

## Getting set up

```bash
git clone https://github.com/NachiketPatil26/readez.git
cd readez
pnpm install
pnpm dev            # http://localhost:1420
```

Node 22+ and pnpm 10+ are required. Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for a tour of the code.

Handy test books: grab free EPUBs from [Standard Ebooks](https://standardebooks.org) (or use the in-app **Discover** tab). Please don't commit copyrighted books — `public/_samples/` is git-ignored for local test files.

## Before opening a pull request

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

- Keep PRs focused — one feature or fix per PR.
- Add or update tests in `src/lib/__tests__` for logic changes (formats, dictionary, locators…).
- For UI changes, include before/after screenshots — ideally on a phone size and a desktop size.
- Check light, sepia and dark themes, and at least one EPUB and one PDF.
- UI copy should be plain-language (e.g. "1×, 2×" rather than milliseconds).

## Commit messages

Short imperative summary (`Add scroll mode`, `Fix PDF figure cropping`), with a body explaining *why* when it isn't obvious.

## Good first issues

Look for the [`good first issue`](https://github.com/NachiketPatil26/readez/labels/good%20first%20issue) label. Ideas that are always welcome:

- New dictionary languages (see `scripts/build-dictionary.mjs`)
- Accessibility improvements (keyboard navigation, screen-reader labels)
- Format edge cases — attach a public-domain sample that misbehaves

## Licensing

By contributing you agree that your contributions are licensed under the [MIT License](LICENSE).
