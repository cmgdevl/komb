# Komb: demo video script (2:00 at most)

**Kwara AI Summit 2.0.** One take or a few cuts, screen recording of the running app plus a voice-over. Total length must stay at or under 2:00.

**Sample data, said up front.** Every medicine, company, registration number, batch and alert in the demo is fictional, as the summit asks ("Use test or sample data"). Each sample alert copies the pattern of a real 2026 NAFDAC public alert and links to it. The NAFDAC reporting contacts, the MAS scratch-code SMS shortcodes and the Kwara LGAs are real. The first shot says this on screen and in the voice-over.

Controls are named below by their text in the app (sample pack names, button names, verdict labels), never by position, because the layout is being redesigned. Verdict lines in *italics* are the app's exact words.

---

## Before recording

1. Run the app with a Gemini key: put `GEMINI_API_KEY` in `.env.local`, then `npm run dev` and open http://localhost:3000. Record at a phone size (390 px wide) or on a phone, so the video reads on small screens.
2. Clear **Recent checks** (the pharmacy intake log): the trash button labelled "Clear scan log". A clean list makes the results easy to follow.
3. Rehearse each tap once. Repeat photos are answered from a 10-minute cache, and each device gets 20 fresh photo reads per 10 minutes, so don't rehearse the photo shots dozens of times.
4. For the radar shot you need three devices pointed at the same server: three phones on the laptop's Wi-Fi opening `http://<laptop-ip>:3000`, or a deployment with Upstash Redis set (`UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`). Three different browsers or browser profiles on one laptop also count as three devices (private windows of one browser share storage and count as one); if you use them, say so in the voice-over.
5. Samples to tap, in order: **Proquinel front + back (SA-02)**, **Kovipara 500mg (genuine sample)**, then the test case **Radar Batch Test**. Optional: **Glucorax (sample alert SA-04)**.
6. Don't send the report email for real. Its subject starts with "[SAMPLE DATA TEST, NOT A REAL REPORT]" so NAFDAC would ignore it, but there is no need to send it.
7. **If photo reading is slow or fails on the day:** use the instant rule-engine test cases instead. They skip the photo step, run the same rules and work offline. Use **Stolen number C7-3316** in place of the Proquinel photo and **Genuine Vitaferr B12** in place of the Kovipara photo, and say "this is the same check without the photo step".

---

## Shot list

| Time | On screen | Voice-over |
| :--- | :--- | :--- |
| 0:00 to 0:10 | Title card: Komb logo, "Check a medicine pack before you take it", and the line "Demo on fictional sample data. NAFDAC contacts, MAS shortcodes and Kwara LGAs are real." | "This is Komb. Everything you'll see runs on fictional sample data, copied from the patterns of real NAFDAC alerts this year. At a chemist's counter in Kwara, the buyer looks at the box and trusts the seller. Komb checks the box first." |
| 0:10 to 0:22 | The app. Tap **Proquinel front + back (SA-02)**: both photos load and the counter shows 2/2. Tap **Check both photos**. The reading state shows while Gemini reads (2 to 6 seconds). | "Two photos of a sample pack, front and back. The AI only reads what is printed. It has no say in the verdict." |
| 0:22 to 0:40 | The result: **Stop: do not take**, *"Do not take this pack: it matches an active safety alert"*. Show the registry comparison: the pack's Proquinel next to the registered owner, Vitaferr B12 Capsules by Telmora Healthcare Ltd, number C7-3316. Scroll to the findings, then tap **Copy pre-filled report**. | "Plain code checks the read against safety alerts, a blacklist and the registry. This pack prints C7-3316, but that number belongs to Vitaferr B12 Capsules. A real number on the wrong medicine means it was stolen, so the answer is Stop. Komb shows the real owner side by side and has the NAFDAC report ready to send." |
| 0:40 to 0:58 | Tap **Check another pack** (or scroll back to the photos), tap **Kovipara 500mg (genuine sample)**, then **Check photo**. The result: **No warning on file**, *"No warnings found: registration matches the sample registry"*. Point at the scratch-code SMS button. | "Now a genuine sample pack. No warning on file: the number, medicine and maker match the record. Komb doesn't call it genuine. It tells you to confirm the pack with its scratch code, and gives you the SMS to send." |
| 0:58 to 1:22 | Three devices side by side, each with LGA set to **Ilorin East**. Phone 1 taps **Radar Batch Test**: the finding reads *"1 of 3 sightings in Ilorin East (48h)"*. Phone 1 taps it again: still 1 of 3, with *"Your repeat scan was deduplicated so one phone cannot skew the count."* Phones 2 and 3 tap it. Phone 3 shows **Pause: check closely**, *"Pause: multiple people in Ilorin East flagged this same batch"*. Tap **Refresh** on the Kwara LGA radar: batch KW-8821 at 3/3 phones. | "When three different phones flag the same batch in one LGA within 48 hours, everyone checking that batch there sees a Pause. One phone repeating itself counts once, and typed-in entries never count. A cluster says Pause, never Stop." |
| 1:22 to 1:36 | Switch the phone to airplane mode: the status badge changes to Offline. Tap **Enter pack details manually**, type Product name "Amoxiclan 625mg Tablets", NAFDAC reg no "C7-5630", Batch no "OK3N", tap **Check against NAFDAC rules**. The result: **Stop: do not take**, matched sample alert SA-03, checked on the phone. | "No signal? Typed-in checks still run every rule on the phone. This batch is on a sample alert, so it stops, offline." |
| 1:36 to 1:52 | `AGENT_LOG.md` open on GitHub, then the README's Proof table: 21 engine tests, 11 error-state tests, 972 rule-matrix cases, 25 browser end-to-end tests, 84 sample-data checks against the live Greenbook. | "We built Komb with Gemini CLI and Claude Code, and logged every time the agents were wrong. A genuine iron supplement was once blocked by a stolen number. A blurry fake once came back green, so now an unsure read is never cleared. Every fix has a test, and CI runs them on every change." |
| 1:52 to 2:00 | Komb logo and github.com/cmgdevl/komb | "Komb never certifies a medicine. It tells you what it checked, what it found, and what to do next. Buying medicine in Kwara shouldn't be a guess." |

**Optional swap (if the radar can't be filmed):** replace 0:58 to 1:22 with **Glucorax (sample alert SA-04)** and **Check photo**. Say: "This name is one letter off a registered medicine, Glucora, and its batch is on a sample alert. Lookalike names are caught by code, by spelling distance, not by the model's opinion." Read the verdict off the screen; in our live runs this photo came back **Stop: do not take** every time.

---

## Questions judges may ask

- **"Can a photo prove the tablet is real?"** No, and Komb never claims it. It checks what is printed against alerts, the blacklist and the registry, then sends you to the scratch code or to NAFDAC. A perfect copy with a genuine number and batch passes; that is what the scratch code is for.
- **"Why sample data?"** The summit asks for test or sample data. Each sample alert copies a real 2026 NAFDAC alert pattern and links to it, and `npm run check:sample-data` searched the live Greenbook to make sure no sample name, number or company matches a real one (84 checks passed).
- **"What does the AI decide?"** Nothing. Gemini returns the printed fields and which ones it was unsure of. Five fixed checks in `lib/verification-engine.ts` make the verdict, and any unsure name, number, batch or maker gives Pause.
- **"Can one person fake a radar alert?"** One phone counts once per batch per LGA per 48 hours, and typed-in entries never vote. Someone with three phones could still push a batch to three, which is why a cluster only says Pause, never Stop.
- **"What hasn't been done yet?"** It hasn't been tested with buyers or pharmacists in Kwara, and it runs on fictional data until it is connected to the live alert feed and Greenbook records.
