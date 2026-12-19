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

There are 23 colours. Before adding one, check whether an existing token already does the job.

### Brand

| Token | Hex | Role | Contrast |
|---|---|---|---|
| `brand` | `#2f3a8f` | Logo tile, every primary button (Check photo, Check against NAFDAC rules, Try again, Retake photo), links, focus rings, online and radar icons, radar progress bars, MAS SMS button | 9.9:1 on white |
| `brand-hover` | `#252e72` | Hover state of brand buttons | 12.3:1 |
| `brand-tint` | `#eceefa` | Icon tiles, the photo slot hover, the scanner lens light | brand text on it 8.6:1 |
| `brand-deep` | `#2f3a8f` | The logo tile, in both themes (white mark on Indigo) | |
| `on-fill` | `#ffffff` | Text and icons on any brand or verdict fill (buttons, badges) | |

### Ink (text)

| Token | Hex | Role | Contrast on canvas |
|---|---|---|---|
| `ink` | `#15181c` | Headings, body text | 16.3:1 |
| `ink-2` | `#4b525b` | Secondary text, descriptions | 7.2:1 |
| `ink-3` | `#5f6670` | Labels, hints, timestamps | 5.3:1 |

### Surfaces and lines

| Token | Hex | Role |
|---|---|---|
| `canvas` | `#f6f5f0` | Page background, inputs, photo drop zones, notes (footer, radar notices, error icon tile), browser theme colour |
| `card` | `#ffffff` | Cards and panels, the "Need back or side photo" result card |
| `raised` | `#fbfaf7` | A surface step inside a card: findings, stat tiles, recent checks, the photo composer |
| `line` | `#e2dfd6` | Card borders, dividers |
| `line-strong` | `#d6d2c7` | Input, button and drop-zone borders, error card and notes |

### Verdicts (meaning, not decoration)

Each verdict has a main colour (icon, badge fill, heading text, button), a `-tint` (card background)
and a `-line` (card border). Button hovers use the main colour at 90% (`hover:bg-stop/90`).

| Verdict | Main | Tint | Line | Heading contrast on tint |
|---|---|---|---|---|
| Stop: do not take | `stop` `#b42318` | `#fef3f2` | `#fecdca` | 6.0:1 |
| Pause: check closely | `caution` `#b54708` | `#fffaeb` | `#fedf89` | 5.2:1 |
| No NAFDAC warning on file | `safe` `#0f5d46` | `#ecfdf5` | `#a7f3d0` | 7.5:1 |
| Need back or side photo | `info` `#475467` | uses `card` | uses `line-strong` | 7.7:1 on white |

Stop and caution look almost the same to people with red-green colour blindness. Verdict badges must
always keep their words and icons; never show a verdict by colour alone.

Errors ("Not checked") are deliberately neutral (`card`, `line-strong`, `ink`), never stop red or
caution amber: a failed check is not a verdict.

Don't remove `stop`, `caution`, `safe` or `info`, or merge any two of them: each is a different
instruction to the person holding the medicine.

### Removed in the palette trim

`ink-hover`, `line-dashed`, `subtle`, `stop-deep`, `caution-deep`, `safe-deep`, `info-deep`,
`info-tint` and `info-line` were merged into the tokens above. The black manual-check button became
Indigo, so every primary action now looks the same.

## Two presentations: light on desktops, dark on phones

Below 768px the app switches to a dark presentation, inspired by phone assistant apps: a large photo card,
typed entry and radar cards, and a bottom navigation within thumb reach. Tablets and desktops keep the
light presentation: a centred assistant panel with the scanner lens and suggested next steps.

Both use the same token names. Only the values change, in one media query in `app/globals.css`, so a
component never checks which theme it is in. Dark values, all AA on their surface:

| Token | Dark value | Contrast |
|---|---|---|
| `canvas` / `card` / `raised` | `#0d0f13` / `#15181e` / `#1c2027` | |
| `ink` / `ink-2` / `ink-3` | `#f1f2f4` / `#b9bfc8` / `#9098a4` | 17.1 / 9.6 / 6.1 on card |
| `brand` | `#a3acff` | 8.4:1 on card; `on-fill` `#0d0f13` on it 9.0:1 |
| `stop` / `caution` / `safe` / `info` | `#ff9184` / `#f8bd5c` / `#63d6a8` / `#b3bdcb` | 7.9 / 9.6 / 8.6 on their tints, 9.4 on card |

On dark, fills are light and the text on them is dark (`on-fill`), so verdict badges and buttons keep
their contrast. The logo tile stays `brand-deep` with a white mark in both themes.

## The scanner lens

`components/KombLens.tsx`: the Barcode K inside a ticked bezel, like the window of a barcode reader. It is
the one rendered object on the screen and replaces a generic AI orb. While a pack is being read, a scan
line sweeps across the bars; with reduced motion turned on, nothing moves.

## Motion

One curve (`--ease-komb`), used for the verdict's entrance (a 6px rise), the error notice and the lens scan
line. Hovers change colour or border only. `prefers-reduced-motion` turns animation off everywhere.
