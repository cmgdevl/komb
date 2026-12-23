# Komb: submission video (1:55, under the 2:00 limit)

> **This is the script of the video submitted on 2026-12-19, kept as a record.** It ran on fictional sample data, as the summit asked, and the sample packs, test cases and the Railway sample-data deploy it names no longer exist in the app. Since 2026-12-22 Komb checks real NAFDAC records only. For the finalist pitch, follow [`DEMO_SCRIPT.md`](DEMO_SCRIPT.md) and the slides in [`PITCH_DECK.md`](PITCH_DECK.md).

**Kwara AI Summit 2.0.** A screen recording of the running app with a voice-over. Shots add up to 1:55, which leaves 5 seconds of slack under the summit's 2:00 limit. `DEMO_SCRIPT.md` is the longer script for the live demo slot; this one is for the recorded video.

**Sample data, said up front.** Every medicine, company, registration number, batch and alert in the demo is fictional, as the summit asks. Each sample alert copies the pattern of a real 2026 NAFDAC public alert. The NAFDAC contacts, MAS scratch-code shortcodes and Kwara LGAs are real. The first shot says this on screen and aloud.

**The interface is being polished while this is written** (a chat-style check and light and dark themes). Actions below say what to do, such as "load the Proquinel sample", not where a button sits. Lines in *italics* are the app's exact words from the engine, which the redesign does not change.

## Before recording (10 minutes)

1. **Where to record.** Photo reads need a Gemini key. Either run locally (`npm run dev` with `GEMINI_API_KEY` in `.env.local`) or use https://komb-production.up.railway.app once the key is set on Railway (`/api/health` must show `"key_configured":true`). Record at phone width (390 px) or on a phone.
2. **Radar shot.** Use the live Railway URL on three phones (or three different browsers on one laptop; say so if you do). The radar is stored in the shared database, so all three see the same count. Set the LGA to **Ilorin East** on each.
3. **Clear the check history** on the recording device so the list starts empty.
4. **Rehearse each tap once.** Each device gets 20 fresh photo reads per 10 minutes; repeat photos come back from a 10-minute cache.
5. **If photo reading fails on the day,** use the instant test cases, which skip the photo step and run the same rules: **Stolen number C7-3316** instead of the Proquinel photos, **Genuine Vitaferr B12** instead of Kovipara. Say "the same check without the photo step".
6. Don't send the report email for real (its subject is marked as a sample test).

## Shot list

| Time | Length | On screen | Voice-over |
| :--- | :--- | :--- | :--- |
| 0:00 to 0:08 | 8 s | Title card: Komb logo, "Check a medicine pack before you take it", and "Demo on fictional sample data. NAFDAC contacts, MAS shortcodes and Kwara LGAs are real." | "This is Komb. Everything here runs on fictional sample data, copied from the patterns of real NAFDAC alerts. At a chemist's counter, the buyer looks at the box and trusts the seller. Komb checks the box first." |
| 0:08 to 0:20 | 12 s | The app. Load the sample **Proquinel front + back (SA-02)** so both photos are attached, then send them for checking. The assistant shows that it is reading the label (2 to 6 seconds). | "Two photos of a sample pack, front and back. The AI only reads what is printed. It has no say in the verdict." |
| 0:20 to 0:38 | 18 s | The answer: **Stop: do not take**, *"Do not take this pack: it matches an active safety alert"*. Show the side-by-side registry comparison (the pack's Proquinel next to *Vitaferr B12 Capsules*, *Telmora Healthcare Ltd*, number C7-3316), the findings, then copy the pre-filled report. | "Plain code checks the read against safety alerts, a blacklist and the registry. This pack prints C7-3316, but that number belongs to Vitaferr B12 Capsules. A real number on the wrong medicine means it was stolen, so the answer is Stop, with the real owner shown and the NAFDAC report ready." |
| 0:38 to 0:52 | 14 s | Start a new check and load **Kovipara 500mg (genuine sample)**. The answer: **No warning on file**, *"No warnings found: registration matches the sample registry"*. Point at the scratch-code SMS. | "A genuine sample pack. No warning on file: number, medicine and maker match the record. Komb doesn't call it genuine. It sends you to the scratch code to confirm this exact pack." |
| 0:52 to 1:16 | 24 s | Three phones side by side on the live site, LGA **Ilorin East**. Phone 1 runs the test case **Radar Batch Test**: *1 of 3 sightings*. Phone 1 runs it again: still 1 of 3, the repeat is not counted. Phones 2 and 3 run it. Phone 3 shows **Pause: check closely**, *"Pause: multiple people in Ilorin East flagged this same batch"*. Refresh the radar: batch KW-8821 at 3 of 3. | "When three different phones flag the same batch in one LGA within 48 hours, everyone checking it there sees a Pause. One phone repeating itself counts once, and typed-in entries never count. The radar lives in a Postgres database on Railway, shared by every phone, and it survives restarts. A cluster says Pause, never Stop." |
| 1:16 to 1:28 | 12 s | Turn on airplane mode; the app shows it is offline. Type a pack by hand: product "Amoxiclan 625mg Tablets", NAFDAC number "C7-5630", batch "OK3N", and check it. The answer: **Stop: do not take**, matched sample alert SA-03, checked on the phone. | "No signal? Typed-in checks still run every rule on the phone. This batch is on a sample alert, so it stops, offline." |
| 1:28 to 1:45 | 17 s | `AGENT_LOG.md` on GitHub, then the README's proof row: 21 engine tests, 11 error-state tests, 972 rule-matrix cases, 25 browser end-to-end tests. | "We built Komb with Gemini CLI and Claude Code, and logged every time the agents were wrong. A genuine iron supplement was once blocked by a stolen number. A blurry fake once came back green, so now an unsure read is never cleared. Every fix has a test." |
| 1:45 to 1:55 | 10 s | Komb logo, komb-production.up.railway.app and github.com/cmgdevl/komb. | "Komb never certifies a medicine. It tells you what it checked, what it found, and what to do next. Buying medicine in Kwara shouldn't be a guess." |

**Total: 1:55** (8 + 12 + 18 + 14 + 24 + 12 + 17 + 10 = 115 seconds).

**If the radar can't be filmed,** replace 0:52 to 1:16 with the sample **Glucorax (sample alert SA-04)**: "This name is one letter off a registered medicine, and its batch is on a sample alert. Lookalike names are caught by code, by spelling distance, not by the model's opinion." Read the answer off the screen.
