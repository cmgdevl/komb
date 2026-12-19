# Kwara AI Summit 2.0: final submission fields

> **As submitted.** Submissions closed on 2026-12-19 at 14:20 WAT (extended from 13:05). This file, `komb-slides.html` and `komb-slides.pdf` are as they stood on `main` at that time (commit `bc79185`). Versions updated after submission are in [`after-submission/`](after-submission/README.md).

Ready to paste. Character counts are measured with Python `len()` on the exact text in each block. Submissions close Saturday 2026-12-19 at 13:05 WAT.

## Project title (46 / 80)

```text
Komb: check a medicine pack before you take it
```

## Description (595 / 600)

```text
Komb checks a medicine pack before you take it. Photograph both sides: an AI agent (Gemini) reads the label, then plain code checks it against safety alerts, a company blacklist and a drug registry, catching fake and stolen NAFDAC numbers. You get Stop, Pause or No warning on file, every reason shown, a pre-filled NAFDAC report and the scratch-code SMS. When 3 phones flag one batch within 48 hours, the Kwara LGA radar, kept in a shared Postgres database, warns everyone nearby. A second agent turns NAFDAC alerts into records. Built with Gemini CLI and Claude Code, on fictional sample data.
```

## Prototype or repository link

```text
https://github.com/cmgdevl/komb
```

Live app (Railway): https://komb-production.up.railway.app. The instant test cases work there without a key; photo reads need `GEMINI_API_KEY` set on the Railway service (check that `/api/health` shows `"key_configured":true`).

## Slides (5 at most, PDF)

[`komb-slides.pdf`](komb-slides.pdf): 5 slides at 1920x1080 (problem, how it works, one sample pack, the database-backed LGA radar, agents and proof). Source: [`komb-slides.html`](komb-slides.html); rebuild with `npx tsx scripts/render-slides.ts` after `npm install`.

## Demo video (2 minutes at most)

Shot list and voice-over: [`VIDEO_SCRIPT.md`](../../VIDEO_SCRIPT.md), 1:55 in total. The longer live-slot script is [`DEMO_SCRIPT.md`](../../DEMO_SCRIPT.md).

## Still to do before 13:05

- Merge the open pull requests into `main` (judges open `main`), and redeploy Railway so the live app matches.
- Set `GEMINI_API_KEY` on the Railway service so photo reads work on the live app.
- Record the video from `VIDEO_SCRIPT.md` and upload it.
- Paste the title, description and link into the submission form and attach the PDF.
