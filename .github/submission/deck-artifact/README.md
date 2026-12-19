# Pitch deck source (Claude slides artifact)

The 5-slide deck built from `PITCH_DECK.md` as a Claude slides artifact: `deck.json`, `deck.css` and one HTML file per slide in `slides/`, with the speaker notes in each slide's `<aside>`. Screenshots are from the app on sample data.

Inside the artifact, images load from its own asset store, so the slides reference `/_blob/...` paths:

| Path in the slides | File here |
| :--- | :--- |
| `/_blob/477d089f323046bb7f4ef66c6dd60e0d` | `images/stop-c7-3316.png` |
| `/_blob/3bbafd7d41d00b461a739350ed19fc9e` | `images/radar-ilorin-east.png` |
| `/_blob/40ddd280906e1472c5f04595263ccc73` | the white mark, `public/brand/svg/komb-mark-on-dark.svg` |
| `/_blob/b0d52ce396870d35f1808602e0bbba55` | `public/brand/png/komb-mark-on-light-512.png` |

The PDF submitted with the entry is `../komb-slides.pdf`.
