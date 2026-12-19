# Komb: Prioritized AI Fine-Tuning & Efficiency Roadmap

> **Dated note (2026-12-19):** the benchmarks below were run on 2026-12-18 against public NAFDAC alert photos and a manufacturer's pack photo. Those photos were removed when the demo moved to fictional sample data, and later live runs showed the Forzigar photo could also come back cleared (see [AGENT_LOG.md](../AGENT_LOG.md), entries 6 and 7). Current photo tests use the rendered sample packs in `scripts/sample-photos/`.

This roadmap is ranked strictly by **real accuracy gain per engineering hour** based on live Dec 18, 2026 benchmarks across official NAFDAC seizure photographs (`042/2026`, `023/2026`, `036/2026`) and genuine Nigerian packaging (`Emzor 04-0411`).

---

## Core Principle: Don't Fine-Tune What Deterministic Code Already Solves

- **Do NOT fine-tune for:** NAFDAC alert matching, Greenbook cross-checking, blacklist matching, expiry math, lookalike brand distance, or LGA cluster counting. Hard TypeScript rules already execute **1,003 cases in 254 ms** with 0% hallucination and 100% auditability.
- **ONLY tune/optimize:** The **perception boundary** (reading hard Nigerian packaging photos cleanly, fast, cheaply, and eventually offline).

---

## Priority 0: Immediate Wins (Zero Training Cost, Hours Not Weeks)

### 1. Client-Side Image Preprocessing for Embossed & Glared Packs (Highest ROI)
* **Observed Live Gap:** On tiny/low-contrast prints (like the cropped 15 KB `alert-036-forzigar-pack.jpg` side panel), `gemini-3.1-flash-lite` misread `Batch No: ATE-262` as `MT5-004` (our deterministic Levenshtein layer still caught `forzigar`, saving the verdict!). Real Nigerian blister strips also have **un-inked embossed/stamped batch & expiry codes** on shiny foil.
* **Efficiency Fix:**
  1. Add a lightweight client-side canvas pass before base64 upload: **auto-contrast stretch + mild unsharp mask** on crop/resize (`1280px` max side) so foil-embossed digits pop without sending 5 MB images.
  2. Add a **"Zoom / Crop Batch Stamp"** secondary helper when `batch_no === null` or `exp_date === null` on a batch-specific alert (like Augmentin `AC3N`).

### 2. Few-Shot Visual Grounding + Structured Confidence Per Field
* **Observed Live Gap:** `gemini-3.1-flash-lite` averaged **1.4s–2.5s**, but currently returns no per-field readability confidence (only `unreadable_fields[]`).
* **Efficiency Fix:**
  1. Add **2–3 compact text examples** in the system prompt showing exact Nigerian NRN formats (`04-0411`, `A4-4845`, `B4-7310`, `A11-0947`, `02-3457`) and common OCR confusions (`0` vs `O`, `1` vs `I`, `5` vs `S`, `B` vs `8`) so the model never swaps `04-6433` for `O4-6433`.
  2. Add `low_confidence_fields: string[]` so the UI highlights any blurry batch/NRN field in an inline editable confirmation chip right above the verdict instead of silently trusting a blurry read.

### 3. Per-Field Image Response Caching (SHA-256)
* **Efficiency Fix:** Hash uploaded image bytes client/server-side (`SHA-256`) and cache the pure OCR JSON for 10 minutes (in Upstash Redis / memory) so re-scanning or retrying the same photo costs **0 API tokens and < 20 ms**.

---

## Priority 1: Evaluation Harness Before Any Fine-Tuning (Days 1–5 Post-Summit)

Never fine-tune blind. Build a **150–300 image labeled Nigerian Pharma Benchmark Dataset** collected from Ilorin community pharmacies (real cartons, foil blister strips, syrups, glare, low light, rotated text):
* **Target Metrics to Track Automatically (`npm run eval:ocr`):**
  * Exact NRN Character Accuracy (Target: **$\ge$ 99.0%**)
  * Exact Batch No Accuracy on embossed foil (Target: **$\ge$ 95.0%**)
  * Expiry Month Accuracy (Target: **$\ge$ 98.0%**)
  * Panel Visibility (`nrn_panel_visible`) F1 (Target: **$\ge$ 95.0%**)
  * Median p50 latency (Target: **$\le$ 2.0s**)

---

## Priority 2: Supervised Fine-Tuning / LoRA (Only Where Eval Proves Base Model Misses)

Only after P1's 200-image benchmark identifies systematic failure modes:
1. **Cloud Hosted SFT (Gemini Tuned Model / Vertex AI):**
   * Fine-tune a lightweight flash-lite model on **500–1,000 real Nigerian packaging pairs** specifically targeting:
     * Foil-embossed batch & expiry stamps (un-inked metallic indentations).
     * Distinguishing **Manufacturer vs Marketing Authorisation Holder (MAH) vs Sole Agent** on contract-manufactured cartons (critical for Greenbook 3-way matching!).
     * Identifying all 5 NAFDAC MAS scratch-panel templates visually (`PharmaSecure 38351`, `Sproxil 38353`, `Savante 38120`, `UBQ-t/Kezzler 20966`, `M-Pedigree 1393`) even when vendor text is tiny.
2. **True Offline On-Device OCR (Phase 2: Zero Data Cost for Rural Kwara):**
   * Distill/quantize a small open VLM or OCR pipeline (**PaddleOCR / Qwen2.5-VL-3B-Instruct Q4 / Gemma-3n** via WebGPU / ONNX Runtime Mobile) trained on the exact same 1,000-image Nigerian pack corpus so **camera scanning works 100% offline** in Kaiama, Baruten, Edu, and Patigi with zero cloud API bill.

---

## Summary Decision Matrix

| Optimization | Effort | Cost | Impact on Accuracy / Speed | Do When? |
| :--- | :---: | :---: | :--- | :--- |
| `ipv4first` + `gemini-3.1-flash-lite` | Done | $0 | **6x faster** (`14s` $\rightarrow$ `1.4–2.5s`) | **Shipped** |
| Canvas contrast/sharpen + inline field edit | 2 hrs | $0 | Fixes blurry foil batch OCR | **Next (Pre-Pilot)** |
| Nigerian NRN/confusion prompt + Redis OCR cache | 2 hrs | $0 | Cuts repeat latency to `<20ms`, fewer `0/O` errors | **Next (Pre-Pilot)** |
| 200-photo Ilorin pharmacy eval set | 3 days | $0 | Objective ground truth before training | **Week 1 Pilot** |
| SFT on 500–1,000 Nigerian packs (MAH + MAS + foil) | 1 week | Low | Raises foil batch & MAS vendor accuracy `>96%` | **Month 1** |
| Quantized on-device OCR/VLM (offline camera) | 3 weeks | Medium | Enables 100% offline camera OCR in rural LGAs | **Month 2–3** |
