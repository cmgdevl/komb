# Stage pitch deck (made after submission)

[`komb-pitch.pptx`](komb-pitch.pptx) is the 5-slide deck for the 8-minute finalist pitch. It was made on 2026-12-19 after submissions closed at 14:20 WAT and is **not** part of the submission. The submitted deck is [`.github/submission/komb-slides.pdf`](../../.github/submission/komb-slides.pdf).

It uses the submitted deck's design (indigo on warm paper, white cards, the Komb mark) and takes the strongest lines from the longer deck Gemini drafted, cut down so each slide carries one message and the talk carries the rest. Each slide's speaker notes hold the talk track and its timing.

| Slide | Message | Time |
| :--- | :--- | :--- |
| 1 · The problem | Buying medicine is a guess; four sources, none checked at the counter | 1:00 |
| 2 · How it works | The AI reads, code decides; four answers | 1:15 |
| 3 · Live demo | A stolen registration number is a Stop (then the live app) | 2:30 |
| 4 · The radar | A radar one phone can't fake | 1:30 |
| 5 · Built with agents | It runs today, on real NAFDAC data; the ask | 1:30 |

The alert watcher agent on slide 5 is marked as added after submission, in the slide and in the notes.

Rebuild:

```bash
npm install --no-save pptxgenjs
node docs/pitch-deck/build-pptx.cjs
```
