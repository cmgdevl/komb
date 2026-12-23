# Komb: live demo script (about 2 minutes)

**Kwara AI Summit 2.0, finalist pitch.** Run on the live app, https://komb-production.up.railway.app, on real NAFDAC records. The script for the summit-day sample-data demo is at commit [`bc79185`](https://github.com/cmgdevl/komb/blob/bc79185/DEMO_SCRIPT.md).

Controls are named by their text in the app, never by position. Verdict lines in *italics* are the app's exact words.

The packs here are the subjects of real NAFDAC public alerts. Type their details from the alert; don't buy or carry a counterfeit pack to the stage. Feroglobin B12 and Augmentin are genuine products whose names or numbers counterfeiters copied: say so when you show them.

---

## Before you go on (10 minutes)

1. Open https://komb-production.up.railway.app/api/health. Check `"status":"ok"` and, for photo reads, `"key_configured":true`. Without a key, every step below except the radar works by typing.
2. Confirm the deploy is current: `/scan` should offer **Enter pack details manually**, and `/pharmacy` should open the stock intake.
3. On the demo phone, clear the check history (**Clear scan log**) and set the LGA to **Ilorin South**.
4. Rehearse each step once. Each device gets 20 fresh photo reads per 10 minutes; a repeated photo comes back from a 10-minute cache and never counts toward the radar.
5. Have the slides PDF and a screen recording of this demo ready offline, in case the venue network fails.
6. Don't send the report email for real.

## The demo

| Time | On screen | Say |
| :--- | :--- | :--- |
| 0:00 to 0:15 | The landing page. Type `02-3457` in the quick check and tap **Verify**. The answer: **Stop: do not take**, linked to NAFDAC Public Alert 042/2026. | "One number, typed at the counter. NAFDAC says 02-3457 is a fake number printed on counterfeit artemether-lumefantrine. Komb says Stop and links the notice." |
| 0:15 to 0:50 | `/scan`, **Enter pack details manually**. Product name "Projeanil 100mg", NAFDAC reg no "04-6433", batch "BN600". Tap **Check against NAFDAC & product rules**. The answer: **Stop: do not take**, *"Do not take this pack: it matches an active safety alert"*. Show the side-by-side comparison: the pack's Projeanil next to *Feroglobin B12 Capsules*, *Vitabiotics Nigeria Ltd*. Tap **Copy** on the pre-filled report. | "This is NAFDAC Alert 023/2026: fake Proguanil sold as Projeanil. Its number, 04-6433, is real, but it belongs to Feroglobin B12 by Vitabiotics. A real number on the wrong medicine means it was stolen, so Komb says Stop, shows the real owner, and has the NAFDAC report ready." |
| 0:50 to 1:05 | **New verification**, then type "Feroglobin B12 Capsules", "04-6433", maker "Vitabiotics Nigeria Ltd". The answer: **No warning on file**, *"No warnings found: registration matches the NAFDAC Greenbook"*. Point at the scratch-code SMS. | "The genuine owner of that number. Same number, right medicine, right maker: no warning. Komb doesn't call it genuine; it sends you to the scratch code to confirm this exact pack." |
| 1:05 to 1:20 | **New verification**, type "Emzor Paracetamol 500mg Tablets", "04-0411", maker "Emzor Pharmaceutical Industries Ltd": **No warning on file**. Tap **Correct a misread digit**, change the number to `04-6433`, tap **Re-check rules instantly (no extra AI call)**: **Stop: do not take**. | "If the camera misreads a digit, you fix it in place and the rules re-run, with no new AI call. Change one number and the answer changes with it." |
| 1:20 to 1:35 | Switch to airplane mode; the badge changes to Offline. Type "Augmentin 625mg Tablets", "04-1928", batch "AC3N": **Stop: do not take**, NAFDAC Alert 024/2026, checked on the phone. | "No signal. Typed checks still run every rule on the phone. Augmentin is a genuine product, but NAFDAC flagged batch AC3N as counterfeit. Other batches pass; this one stops." |
| 1:35 to 1:50 | Back online, open `/radar`. | "When three different phones photograph a flagged pack in one LGA within 48 hours, everyone checking that batch there sees a Pause. One phone counts once; typed entries and resent photos never count; a cluster says Pause, never Stop. And this list stays current on its own: an agent reads NAFDAC's alerts every six hours, and a person approves each one." |
| 1:50 to 2:00 | Komb logo, the live app and the repo address. | "Komb never certifies a medicine. It tells you what it checked, what it found, and what to do next. Buying medicine in Kwara shouldn't be a guess." |

**To show a live photo read**, if the key is set: photograph the front and back of any genuine pack you have, tap **Check both photos**, and read the answer off the screen. Don't promise the verdict in advance.

**To show the radar rising live** (optional, needs the key and three phones on Ilorin South): open the NAFDAC Alert 023/2026 notice on a laptop and have three phones each photograph its pack picture and tap **Check photo**. Each phone's photo is different, so each one counts; the third phone shows **Pause: check closely**, and `/radar` lists the batch at 3 of 3. Rehearse it first: it depends on the model reading the notice's photo.

---

## Questions judges may ask

The full set, with answers to rehearse, is in the pitch brief. The short ones:

- **"Can a photo prove the tablet is real?"** No, and Komb never claims it. It checks what is printed against alerts, the blacklist and the registry, then sends you to the scratch code or to NAFDAC.
- **"What does the AI decide?"** Nothing. Gemini returns the printed fields and which ones it was unsure of. Five fixed checks in `lib/verification-engine.ts` decide, and any unsure name, number, batch or maker gives Pause.
- **"Can one person fake a radar alert?"** One phone counts once, typed entries and resent photos never count, and the network-address limit can't be dodged by rewriting a header. Someone with three phones and three different photos could still push a batch to three, which is why a cluster only ever says Pause.
- **"The entry used sample data. Why is this different?"** The summit asked for sample data, so the submitted version used it. Since 2026-12-22 Komb runs on NAFDAC's real public records.
- **"What hasn't been done yet?"** It hasn't been tested with buyers or pharmacists in Kwara. That is the pilot.
