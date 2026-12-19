# Third-party notices and permissions

Komb is MIT licensed (see [LICENSE](LICENSE)). This file lists what it uses that someone else made, under which licence, and how each piece of outside material is used. Versions are the ones in `package-lock.json`.

## Shipped in the app

| Package | Version | Licence | Used for |
| :--- | :--- | :--- | :--- |
| [next](https://github.com/vercel/next.js) | 16.5.3 | MIT | App framework, API routes |
| [react](https://github.com/facebook/react), react-dom | 19.3.1 | MIT | UI |
| [@google/genai](https://github.com/googleapis/js-genai) | 3.11.1 | Apache-2.0 | Calls the Gemini model that reads pack photos and alert notices |
| [zod](https://github.com/colinhacks/zod) | 4.6.7 | MIT | Validates model output and API input |
| [lucide-react](https://github.com/lucide-icons/lucide) | 1.94.0 | ISC | Icons |

## Fonts

IBM Plex Sans and IBM Plex Mono, by IBM, under the [SIL Open Font License 1.1](https://openfontlicense.org). The app loads them through `next/font/google`, which serves the font files from the app itself. `scripts/generate-brand-assets.mjs` uses IBM Plex Sans (from `@fontsource/ibm-plex-sans`, same licence) to draw the wordmark into the logo files in `public/brand/`.

## Build and test tools (not shipped)

TypeScript (Apache-2.0), Tailwind CSS and @tailwindcss/postcss (MIT), tsx (MIT), Playwright (Apache-2.0), sharp (Apache-2.0), opentype.js (MIT), @types/node, @types/react and @types/react-dom (MIT).

## Outside material and permissions

- **Pack photos.** Every pack photo in `public/demo-packs/` and `scripts/sample-photos/` is a fictional pack drawn from HTML by `scripts/render-sample-packs.ts`. No photo of a real product, and no photo taken by someone else, is in the current tree. Earlier commits contained public NAFDAC alert photos and a manufacturer's pack photo. They were removed on 2026-12-19 and are still in the git history.
- **Medicine data.** Every medicine, company, registration number, batch and alert in `data/komb-seed-data.json` is fictional sample data. Each sample alert links to the real NAFDAC public alert whose pattern it copies (fabricated number, stolen number, batch-specific fake, misspelled lookalike). Komb links to those pages and doesn't copy their text or images. `npm run check:sample-data` checks that no sample name, number or company matches a record in the live NAFDAC Greenbook.
- **Public contacts.** The NAFDAC reporting contacts and the MAS (scratch-code) SMS shortcodes are real, public service numbers, listed so a person can report a pack or check a scratch code.
- **Logo and brand.** The Komb mark, colours and logo files were made for this project (`docs/BRAND.md`).
