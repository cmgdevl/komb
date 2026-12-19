# After submission

Submissions closed on 2026-12-19 at 14:20 WAT. The files one level up are the submission pack as it stood on `main` at that time (commit `bc79185`). The files here were updated afterwards and were **not** part of the submission.

| File | What changed | When |
| :--- | :--- | :--- |
| [`komb-slides-updated.pdf`](komb-slides-updated.pdf) | Slide 1 says real packs are checked against real NAFDAC data; slide 5 adds the alert watcher agent and current test counts (24 engine, 9 agent, 1,197 rule-matrix) | Written 13:49 WAT on a branch, merged to `main` at 14:26 WAT in PR #11 |
| Description below | Mentions real NAFDAC data and the alert watcher agent | Written 13:48 WAT on a branch, first shown to the team at about 14:27 WAT, merged at 14:26 WAT in PR #11 |

Rebuild the updated slides with `git show 217d498:.github/submission/komb-slides.html`.

## Updated description (581 / 600, not submitted)

```text
Komb checks a medicine pack before you take it. Photograph both sides: Gemini reads the label, then plain code checks it against real NAFDAC alerts, its warning list and the live Greenbook registry, catching fake and stolen NAFDAC numbers. You get Stop, Pause or No warning on file, every reason shown, and a pre-filled NAFDAC report. A watcher agent reads NAFDAC's alert page every 6 hours, has Gemini turn new medicine alerts into records and queues them for approval. When 3 phones flag one batch in 48 hours, the Kwara LGA radar warns everyone nearby. Demo packs are fictional.
```
