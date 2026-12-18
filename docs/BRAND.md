# Komb brand

## Logo: Barcode K (bold bars)

A K drawn as seven barcode bars, pointing at the batch and NAFDAC numbers Komb reads off a pack.
The geometry lives in one place, `scripts/generate-brand-assets.mjs` (`BARS`), and is mirrored in
`components/KombMark.tsx` for use inside the app. If the mark changes, change both, then run:

```bash
npm run brand:assets
```

Rules:

- Use the mark in **Indigo on light backgrounds** or **white on dark / Indigo backgrounds**. Never in red,
  amber or green: those colours carry verdict meaning inside the app.
- Leave clear space around it of at least the width of the thickest bar.
- Don't add a check mark, cross, shield, eagle or seal. Komb never claims a pack is genuine and is
  not affiliated with NAFDAC.
- Below 24px the thin second bar merges into the stem. That is expected; the K still reads.

### Files (`public/brand/`)

| File | Use it for |
|---|---|
| `svg/komb-logo-on-light.svg` | Logo (mark + "Komb") on white or light paper. Indigo mark, near-black text. |
| `svg/komb-logo-on-dark.svg` | Logo on dark or photo backgrounds. White mark and text. |
| `svg/komb-mark-on-light.svg` / `-on-dark.svg` | The K alone, when the name is already nearby. |
| `svg/komb-app-icon.svg` | Rounded Indigo tile with the white K. |
| `svg/komb-app-icon-maskable.svg` | Full-bleed tile for Android adaptive icons (mark sits in the safe zone). |
| `png/komb-logo-on-{light,dark}-{600,1200,2400}.png` | Transparent PNG logo, three widths. |
| `png/komb-mark-on-{light,dark}-{512,1024}.png` | Transparent PNG mark. |
| `png/komb-app-icon-{16…1024}.png`, `png/komb-app-icon-maskable-512.png` | App icon at store and favicon sizes. |
| `png/komb-social-1200x630.png` | Social preview, lossless copy. |
| `jpg/komb-logo-on-light-1200.jpg` | Logo on a white background (JPEG has no transparency). |
| `jpg/komb-logo-on-dark-1200.jpg` | Logo on a `#15181c` background. |
| `jpg/komb-mark-on-{light,dark}-1024.jpg`, `jpg/komb-app-icon-1024.jpg`, `jpg/komb-social-1200x630.jpg` | JPEG versions for tools that won't take PNG or SVG. |

Wired into the app: `app/favicon.ico` (16/32/48), `app/icon.svg`, `app/apple-icon.png` (180),
`public/icon.svg`, `public/icons/icon-{192,512}.png`, `public/icons/icon-maskable-512.png`
(manifest), and `public/og.jpg` (Open Graph / X card, declared in `app/layout.tsx`).

## Icons: Lucide at stroke 1.5

The app uses [Lucide](https://lucide.dev) (`lucide-react`). Chosen after comparing nine libraries
(Lucide, Phosphor, Tabler, Carbon, Material Symbols, Heroicons, Remix Icon, Iconoir) against the logo:
it covers all the app's icons cleanly, stays neutral next to IBM Plex and needs no extra package.

Rules:

- Always `strokeWidth={1.5}`, at every size. Don't mix weights.
- Sizes: `h-3.5 w-3.5` inline with small text, `h-4 w-4` in buttons and inputs, `h-5 w-5` for the
  verdict icon. Nothing larger inside the UI.
- Colour comes from the text it sits with (`currentColor`), or `text-brand` for status icons such as
  Online and the radar. Verdict icons take their verdict colour.
- Icons that stand alone (the trash button, for example) need an `aria-label` on their button.
- Don't use Lucide's check marks to suggest a pack is genuine. A tick means "this rule found nothing",
  never "this medicine is real".

## Colour

Every colour is a token in `app/globals.css` (`@theme`), used as Tailwind classes such as `bg-brand`,
`text-stop`, `border-line`. There are no hex values in the components. Change a token and the whole
app follows.

The one rule: **green means only "no NAFDAC warning on file".** The brand is Indigo so that no
button, link or logo carries the "safe" signal.

Contrast is WCAG 2 against the background the colour is actually used on. AA needs 4.5:1 for body text.

### Brand

| Token | Hex | Role | Contrast |
|---|---|---|---|
| `brand` | `#2f3a8f` | Logo tile, Check photo button, links, focus borders, online and radar icons, radar progress bars, MAS SMS button | 9.9:1 on white |
| `brand-hover` | `#252e72` | Hover state of brand buttons | 12.3:1 |

### Ink (text)

| Token | Hex | Role | Contrast on canvas |
|---|---|---|---|
| `ink` | `#15181c` | Headings, body text, the manual-check submit button | 16.3:1 |
| `ink-hover` | `#2c3138` | Hover of that one black button | — |
| `ink-2` | `#4b525b` | Secondary text, descriptions | 7.2:1 |
| `ink-3` | `#5f6670` | Labels, hints, timestamps | 5.3:1 |

### Surfaces and lines

| Token | Hex | Role |
|---|---|---|
| `canvas` | `#f6f5f0` | Page background, inputs, browser theme colour |
| `card` | `#ffffff` | Cards and panels |
| `subtle` | `#efede6` | Footer note, list dividers |
| `line` | `#e2dfd6` | Card borders |
| `line-strong` | `#d6d2c7` | Input and button borders |
| `line-dashed` | `#c9c4b7` | Dashed photo drop zones only |

### Verdicts (meaning, not decoration)

Each verdict has a main colour (icon, badge fill, button), a `-deep` shade (heading text on the tint),
a `-tint` (card background) and a `-line` (card border).

| Verdict | Main | Deep | Tint | Line | Text contrast on tint |
|---|---|---|---|---|---|
| Stop — do not take | `stop` `#b42318` | `#912018` | `#fef3f2` | `#fecdca` | 6.0 / 8.0 |
| Pause — check further | `caution` `#b54708` | `#93370d` | `#fffaeb` | `#fedf89` | 5.2 / 7.2 |
| No NAFDAC warning on file | `safe` `#0f5d46` | `#0b4a37` | `#ecfdf5` | `#a7f3d0` | 7.5 / 9.7 |
| Need back or side photo | `info` `#475467` | `#344054` | `#f2f4f7` | `#d0d5dd` | 7.0 / 9.5 |

Stop and caution look almost the same to people with red-green colour blindness. Verdict badges must
always keep their words and icons; never show a verdict by colour alone.

### Candidates to merge or remove

These would shrink the palette without changing what anything means:

- `ink-hover` — used by one button. Making that button `brand` like Check photo removes both it and
  the only black primary button.
- `line-dashed` — two drop zones. Could use `line-strong`.
- `subtle` — could be `line` for dividers and `canvas` for the footer.
- The four `-deep` shades — headings could use the main colour; all still pass AA except caution on
  its tint, which drops to 5.2:1 (still passes).
- `info-tint` / `info-line` — one card. Could reuse `subtle` / `line-strong`.

Don't remove `stop`, `caution`, `safe` or `info`, or merge any two of them: each is a different
instruction to the person holding the medicine.
