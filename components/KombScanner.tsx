"use client";

import React, { useCallback, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  FileText,
  History,
  ImagePlus,
  Info,
  Keyboard,
  Loader2,
  Mail,
  MapPin,
  MessageSquare,
  Pencil,
  Phone,
  Radio,
  RefreshCw,
  ScanLine,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Wifi,
  WifiOff,
  X,
  XCircle,
} from "lucide-react";
import { ErrorNotice } from "@/components/ErrorNotice";
import { KombLens } from "@/components/KombLens";
import { KombMark } from "@/components/KombMark";
import {
  addScanLog,
  clearScanLogs,
  getOrCreateDeviceId,
  refreshRadarFeed,
  syncClock,
  useClock,
  useOnline,
  useRadarFeed,
  useScanLogs,
} from "@/lib/client-stores";
import {
  describeScanFailure,
  parseRetryAfter,
  photoFileError,
  readJsonSafely,
  samplePhotoError,
  type ScanMode,
  type ScanUiError,
} from "@/lib/scan-errors";
import { buildScanResponse } from "@/lib/scan-record";
import type {
  ClientLogRecord,
  ImagePayloadItem,
  LayerStatus,
  ScanResponse,
  VerdictLevel,
} from "@/lib/schemas";
import { getFixtureById, type OfficialSamplePhoto } from "@/lib/seed-store";
import { verifyDrugPack } from "@/lib/verification-engine";

interface CatalogProps {
  dataset_version: string;
  data_notice: string;
  sample_data: boolean;
  source_labels: { alert: string; registry: string; blacklist: string };
  counts: {
    nafdac_alerts: number;
    blacklisted_manufacturers: number;
    greenbook_records: number;
    mas_vendors: number;
    demo_fixtures: number;
  };
  kwara_lgas: string[];
  mas_vendors: Array<{ vendor: string; shortcode: string }>;
  sample_photos: OfficialSamplePhoto[];
  fixtures: Array<{
    id: string;
    label: string;
    subtitle: string;
    default_lga: string;
  }>;
}

interface CapturedPhoto extends ImagePayloadItem {
  previewUrl: string;
  slot: "front" | "back";
}

/** Client-side limits. The server gives vision 15 s per model and may try a second model. */
const PHOTO_CHECK_TIMEOUT_MS = 45_000;
const RULES_CHECK_TIMEOUT_MS = 15_000;

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function scrollToSection(el: HTMLElement | null) {
  el?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
}

function formatClock(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

// Bring a new error into view and focus it: the action that caused it may be
// far down the page on a phone. The notice is keyed per error, so this runs
// once for each new error.
function revealError(el: HTMLDivElement | null) {
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  el.focus({ preventScroll: true });
}

// A new key for each new error object, so the notice remounts (and is
// revealed) even when one error replaces another without closing between.
const errorKeys = new WeakMap<ScanUiError, number>();
let lastErrorKey = 0;
function errorKey(error: ScanUiError): number {
  let key = errorKeys.get(error);
  if (key === undefined) {
    key = ++lastErrorKey;
    errorKeys.set(error, key);
  }
  return key;
}

// Show each new result. On a phone the result appears at the top of the page
// while the button that produced it can be two or more screens further down.
// The result section is keyed by scan id, so this runs once per new result.
function revealResult(el: HTMLElement | null) {
  if (!el) return;
  const top = el.getBoundingClientRect().top;
  if (top < 0 || top > window.innerHeight * 0.4) {
    el.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
  }
  el.querySelector<HTMLElement>("#result-heading")?.focus({ preventScroll: true });
}

/**
 * Compresses pack photos to <=1280px JPEG with mild contrast enhancement
 * so low-contrast carton print and foil-embossed batch numbers read cleanly.
 */
function compressImageToJpeg(file: Blob): Promise<{
  base64: string;
  mime_type: "image/jpeg";
  previewUrl: string;
}> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image file"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Could not decode image"));
      img.onload = () => {
        const maxSide = 1280;
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          const ratio = Math.min(maxSide / width, maxSide / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas unavailable for image compression"));
          return;
        }
        ctx.filter = "contrast(1.08) brightness(1.02)";
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.84);
        const base64 = dataUrl.split(",")[1] || "";
        resolve({ base64, mime_type: "image/jpeg", previewUrl: dataUrl });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

/** Short, coloured verdict badge for the intake log (never the raw enum). */
function logBadge(verdict: VerdictLevel): { label: string; cls: string } {
  switch (verdict) {
    case "STOP_DO_NOT_TAKE":
      return { label: "Stop", cls: "bg-stop-tint text-stop" };
    case "CAUTION_CHECK_FURTHER":
      return { label: "Pause", cls: "bg-caution-tint text-caution" };
    case "INCOMPLETE_PHOTO":
      return { label: "Need photo", cls: "border border-line-strong bg-card text-info" };
    default:
      return { label: "No warning", cls: "bg-safe-tint text-safe" };
  }
}

function verdictPalette(verdict: VerdictLevel) {
  switch (verdict) {
    case "STOP_DO_NOT_TAKE":
      return {
        card: "border-stop-line bg-stop-tint",
        badge: "bg-stop text-on-fill",
        soft: "bg-stop-tint text-stop",
        heading: "text-stop",
        label: "Stop: do not take",
        Icon: ShieldAlert,
      };
    case "CAUTION_CHECK_FURTHER":
      return {
        card: "border-caution-line bg-caution-tint",
        badge: "bg-caution text-on-fill",
        soft: "bg-caution-tint text-caution",
        heading: "text-caution",
        label: "Pause: check closely",
        Icon: AlertTriangle,
      };
    case "INCOMPLETE_PHOTO":
      return {
        card: "border-line-strong bg-card",
        badge: "bg-info text-on-fill",
        soft: "bg-raised text-info",
        heading: "text-info",
        label: "Need back or side photo",
        Icon: ImagePlus,
      };
    default:
      return {
        card: "border-safe-line bg-safe-tint",
        badge: "bg-safe text-on-fill",
        soft: "bg-safe-tint text-safe",
        heading: "text-safe",
        label: "No warning on file",
        Icon: ShieldCheck,
      };
  }
}

function layerStatusStyle(status: LayerStatus) {
  if (status === "FAIL") {
    return { dot: "bg-stop", text: "text-stop", label: "Flagged", Icon: XCircle };
  }
  if (status === "WARN") {
    return { dot: "bg-caution", text: "text-caution", label: "Needs check", Icon: AlertTriangle };
  }
  if (status === "PASS") {
    return { dot: "bg-safe", text: "text-safe", label: "Clear", Icon: CheckCircle2 };
  }
  return { dot: "bg-ink-3", text: "text-ink-2", label: "Note", Icon: Clock };
}

function formatLogTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

const VERDICT_GUIDE: Array<{ verdict: VerdictLevel; text: string }> = [
  {
    verdict: "STOP_DO_NOT_TAKE",
    text: "The pack matches a safety alert, a blacklisted company, a stolen or made-up number, or it is past expiry. Set it aside and send the report.",
  },
  {
    verdict: "CAUTION_CHECK_FURTHER",
    text: "Something needs a closer look: an unsure read, a lookalike name, a maker that differs from the record, or a cluster in your LGA.",
  },
  {
    verdict: "INCOMPLETE_PHOTO",
    text: "The registration number was not in view. Add a photo of the back or side, or type the number.",
  },
  {
    verdict: "NO_ALERT_VERIFY_MAS",
    text: "None of the records Komb checked matched. That does not prove the medicine is genuine: confirm with the scratch code if the pack has one.",
  },
];

function csvEscape(val: string | number | boolean | null | undefined): string {
  const s = val == null ? "" : String(val);
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function KombScanner({ catalog }: { catalog: CatalogProps }) {
  const frontInputRef = useRef<HTMLInputElement | null>(null);
  const backInputRef = useRef<HTMLInputElement | null>(null);

  const [lga, setLga] = useState<string>(catalog.kwara_lgas[0] || "Ilorin South");
  const [ward, setWard] = useState<string>("");
  const isOnline = useOnline();
  const logs = useScanLogs();
  const {
    feed: radarFeed,
    loading: radarLoading,
    error: radarError,
    updatedAt: radarUpdatedAt,
  } = useRadarFeed();
  const [loading, setLoading] = useState<boolean>(false);
  const [loadingSampleId, setLoadingSampleId] = useState<string | null>(null);
  const [uiError, setUiError] = useState<ScanUiError | null>(null);
  const [rateLimitUntil, setRateLimitUntil] = useState<number | null>(null);
  const [result, setResult] = useState<ScanResponse | null>(null);
  const [showManual, setShowManual] = useState<boolean>(false);
  const [copiedReport, setCopiedReport] = useState<boolean>(false);
  const [copyFailed, setCopyFailed] = useState<boolean>(false);

  const scannerRef = useRef<HTMLElement | null>(null);
  const radarRef = useRef<HTMLElement | null>(null);
  const manualRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const timedOutRef = useRef<boolean>(false);
  const retryRef = useRef<(() => void) | null>(null);

  const [frontPhoto, setFrontPhoto] = useState<CapturedPhoto | null>(null);
  const [backPhoto, setBackPhoto] = useState<CapturedPhoto | null>(null);

  // Inline correction state (instant deterministic re-check with zero extra AI call)
  const [editingRead, setEditingRead] = useState<boolean>(false);
  const [editProduct, setEditProduct] = useState("");
  const [editNrn, setEditNrn] = useState("");
  const [editBatch, setEditBatch] = useState("");
  const [editExp, setEditExp] = useState("");
  const [editMaker, setEditMaker] = useState("");

  // Manual cut-strip / offline form
  const [manualName, setManualName] = useState("");
  const [manualIngredient, setManualIngredient] = useState("");
  const [manualRegNo, setManualRegNo] = useState("");
  const [manualBatchNo, setManualBatchNo] = useState("");
  const [manualMaker, setManualMaker] = useState("");
  const [manualExp, setManualExp] = useState("");
  const [manualHasAddress, setManualHasAddress] = useState<"unknown" | "yes" | "no">("unknown");
  const [manualHasMas, setManualHasMas] = useState<"unknown" | "yes" | "no">("unknown");

  // Abort an in-flight check if the page goes away (ref callback cleanup on the page root).
  const abortOnUnmount = useCallback((root: HTMLDivElement | null) => {
    if (!root) return;
    return () => abortRef.current?.abort();
  }, []);

  // Ticks once a second only while a rate-limit wait is set.
  const clockNow = useClock(rateLimitUntil !== null);

  function syncInlineEditor(scanRes: ScanResponse) {
    setEditingRead(false);
    setEditProduct(scanRes.extracted.product_name || "");
    setEditNrn(scanRes.extracted.nafdac_reg_no || "");
    setEditBatch(scanRes.extracted.batch_no || "");
    setEditExp(scanRes.extracted.exp_date || "");
    setEditMaker(scanRes.extracted.stated_manufacturer || "");
  }

  function runOfflineLocal(extracted: ScanResponse["extracted"]): ScanResponse {
    const start = performance.now();
    const verification = verifyDrugPack(extracted, {
      lga,
      ward: ward.trim() || undefined,
      radar_summary: {
        backend: "offline_unavailable",
        lga,
        batch_key: extracted.batch_no,
        unique_sightings_48h: 0,
        threshold: 3,
        wards: [],
        cluster_active: false,
        counted_this_device: false,
        duplicate_suppressed: false,
      },
    });
    const rulesMs = Math.max(0, Math.round((performance.now() - start) * 100) / 100);
    return buildScanResponse({
      scanId: `LOC-${Date.now().toString(36).toUpperCase()}`,
      modeUsed: "offline_local",
      lga,
      ward: ward.trim() || undefined,
      visionMs: 0,
      rulesMs,
      totalMs: rulesMs,
      extracted,
      verification,
    });
  }

  async function callScanApi(
    mode: ScanMode,
    payload: Record<string, unknown>,
    offlineFallback?: () => ScanResponse
  ) {
    // Safety: never leave an earlier verdict on screen while, or after, a new check runs.
    // If this check fails, the person must not mistake the old result for this pack's.
    setResult(null);
    setEditingRead(false);
    setUiError(null);
    setCopiedReport(false);
    setCopyFailed(false);
    setLoading(true);
    if (rateLimitUntil !== null && Date.now() >= rateLimitUntil) setRateLimitUntil(null);
    retryRef.current = () => void callScanApi(mode, payload, offlineFallback);

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    timedOutRef.current = false;
    const timer = window.setTimeout(
      () => {
        timedOutRef.current = true;
        controller.abort();
      },
      mode === "image" ? PHOTO_CHECK_TIMEOUT_MS : RULES_CHECK_TIMEOUT_MS
    );

    const useFallback = () => {
      if (!offlineFallback) return false;
      const localRes = offlineFallback();
      setResult(localRes);
      syncInlineEditor(localRes);
      addScanLog(localRes.record_for_client_log);
      return true;
    };

    try {
      const res = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          ...payload,
          lga,
          ward: ward.trim() || undefined,
          device_id: getOrCreateDeviceId(),
        }),
      });

      const data = (await readJsonSafely(res)) as
        | (ScanResponse & { error_code?: string })
        | undefined;

      if (!res.ok || !data || !data.verification) {
        // The server is reachable but failed. The rule checks can still run on this phone.
        if (res.status >= 500 && useFallback()) return;
        const failure = describeScanFailure({
          mode,
          status: res.status,
          errorCode: data?.error_code,
          retryAfterSeconds: parseRetryAfter(res.headers.get("Retry-After")),
        });
        if (failure.retryAfterSeconds) {
          syncClock();
          setRateLimitUntil(Date.now() + failure.retryAfterSeconds * 1000);
        }
        setUiError(failure);
        return;
      }

      setResult(data);
      syncInlineEditor(data);
      addScanLog(data.record_for_client_log);
      void refreshRadarFeed();
    } catch (err) {
      const aborted = err instanceof DOMException && err.name === "AbortError";
      if (aborted && !timedOutRef.current) return; // cancelled by the person: say nothing
      if (useFallback()) return;
      setUiError(
        describeScanFailure({ mode, timedOut: aborted, networkFailure: !aborted })
      );
    } finally {
      window.clearTimeout(timer);
      if (abortRef.current === controller) abortRef.current = null;
      setLoading(false);
    }
  }

  function cancelCheck() {
    timedOutRef.current = false;
    abortRef.current?.abort();
  }

  function openManualEntry() {
    setUiError(null);
    setShowManual(true);
    requestAnimationFrame(() => {
      manualRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      manualRef.current?.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
    });
  }

  function retakePhoto() {
    setUiError(null);
    setFrontPhoto(null);
    setBackPhoto(null);
    frontInputRef.current?.click();
  }

  function retryLast() {
    const retry = retryRef.current;
    setUiError(null);
    retry?.();
  }

  async function handlePhotoPick(
    slot: "front" | "back",
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    setUiError(null);

    try {
      const compressed = await compressImageToJpeg(file);
      const captured: CapturedPhoto = { ...compressed, slot };
      if (slot === "front") {
        setFrontPhoto(captured);
      } else {
        setBackPhoto(captured);
      }
    } catch {
      setUiError(photoFileError());
    }
  }

  async function handleLoadOfficialPhoto(sample: OfficialSamplePhoto) {
    setLoadingSampleId(sample.id);
    setUiError(null);
    retryRef.current = () => void handleLoadOfficialPhoto(sample);
    try {
      const fRes = await fetch(sample.front_url);
      if (!fRes.ok) throw new Error("Could not load official pack photo");
      const fBlob = await fRes.blob();
      const fComp = await compressImageToJpeg(fBlob);
      setFrontPhoto({ ...fComp, slot: "front" });

      if (sample.back_url) {
        const bRes = await fetch(sample.back_url);
        if (!bRes.ok) throw new Error("Could not load back pack photo");
        const bBlob = await bRes.blob();
        const bComp = await compressImageToJpeg(bBlob);
        setBackPhoto({ ...bComp, slot: "back" });
      } else {
        setBackPhoto(null);
      }
    } catch {
      setUiError(samplePhotoError());
    } finally {
      setLoadingSampleId(null);
    }
  }

  async function handleScanPhotos() {
    const selected = [frontPhoto, backPhoto].filter((p): p is CapturedPhoto => Boolean(p));
    if (selected.length === 0) return; // the button is disabled until a photo is added
    await callScanApi("image", {
      mode: "image",
      images: selected.map((p) => ({ base64: p.base64, mime_type: p.mime_type })),
    });
  }

  async function handleInlineRecheck(e: React.FormEvent) {
    e.preventDefault();
    if (!result) return;
    const correctedPack = {
      product_name: editProduct.trim() || null,
      active_ingredient: result.extracted.active_ingredient,
      strength: result.extracted.strength,
      nafdac_reg_no: editNrn.trim() || null,
      batch_no: editBatch.trim() || null,
      exp_date: editExp.trim() || null,
      stated_manufacturer: editMaker.trim() || null,
      has_physical_factory_address: result.extracted.has_physical_factory_address,
      has_mas_scratch_panel: result.extracted.has_mas_scratch_panel,
      mas_vendor_hint: result.extracted.mas_vendor_hint,
      is_small_blister_or_vial: result.extracted.is_small_blister_or_vial,
    };

    await callScanApi(
      "manual",
      { mode: "manual", manual_pack: correctedPack },
      () =>
        runOfflineLocal({
          ...correctedPack,
          is_medicine_pack: true,
          image_quality: "good",
          nrn_panel_visible: true,
          manufacturer_panel_visible: true,
          mfg_date: result.extracted.mfg_date,
          unreadable_fields: [],
          low_confidence_fields: [],
        })
    );
  }

  async function handleFixture(fixtureId: string) {
    const fixture = getFixtureById(fixtureId);
    await callScanApi(
      "fixture",
      { mode: "fixture", fixture_id: fixtureId },
      fixture ? () => runOfflineLocal(fixture.pack) : undefined
    );
  }

  async function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    const manualPack = {
      product_name: manualName.trim() || null,
      active_ingredient: manualIngredient.trim() || null,
      strength: null,
      nafdac_reg_no: manualRegNo.trim() || null,
      batch_no: manualBatchNo.trim() || null,
      exp_date: manualExp.trim() || null,
      stated_manufacturer: manualMaker.trim() || null,
      has_physical_factory_address:
        manualHasAddress === "unknown" ? null : manualHasAddress === "yes",
      has_mas_scratch_panel:
        manualHasMas === "unknown" ? null : manualHasMas === "yes",
      mas_vendor_hint: null,
      is_small_blister_or_vial: null,
    };

    await callScanApi(
      "manual",
      { mode: "manual", manual_pack: manualPack },
      () =>
        runOfflineLocal({
          ...manualPack,
          is_medicine_pack: true,
          image_quality: "good",
          nrn_panel_visible: true,
          manufacturer_panel_visible: true,
          mfg_date: null,
          unreadable_fields: [],
          low_confidence_fields: [],
        })
    );
  }

  function handleExportCsv() {
    const headers = [
      "scan_id",
      "scanned_at",
      "lga",
      "ward",
      "product_name",
      "nafdac_reg_no",
      "batch_no",
      "verdict",
      "top_flag",
      "mode_used",
    ];
    const rows = logs.map((l) =>
      [
        l.scan_id,
        l.scanned_at,
        l.lga,
        l.ward || "",
        l.product_name,
        l.nafdac_reg_no || "",
        l.batch_no || "",
        l.verdict,
        l.top_flag || "",
        l.mode_used,
      ]
        .map(csvEscape)
        .join(",")
    );
    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `komb-pharmacy-intake-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleClearLogs() {
    clearScanLogs();
  }

  async function copyReport(text: string) {
    setCopyFailed(false);
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(text);
      setCopiedReport(true);
      setTimeout(() => setCopiedReport(false), 2500);
    } catch {
      // Blocked or unsupported (older Android browsers, http, in-app browsers):
      // show the report text, selected, so it can be copied by hand.
      setCopiedReport(false);
      setCopyFailed(true);
    }
  }

  // The big phone card opens the camera for whichever side is still missing.
  function openCamera() {
    if (frontPhoto && !backPhoto) backInputRef.current?.click();
    else frontInputRef.current?.click();
  }

  const rateLimitSecondsLeft = rateLimitUntil ? Math.max(0, Math.ceil((rateLimitUntil - clockNow) / 1000)) : 0;
  const reportText = result?.verification.next_actions.nafdac_report_packet
    ? `${result.verification.next_actions.nafdac_report_packet.subject}\n\n${result.verification.next_actions.nafdac_report_packet.body}`
    : "";
  const vStyle = result ? verdictPalette(result.verification.verdict) : null;
  const VerdictIcon = vStyle?.Icon ?? ShieldCheck;
  const photoCount = (frontPhoto ? 1 : 0) + (backPhoto ? 1 : 0);
  const gbComp = result?.verification.greenbook_comparison;
  const radarStale = Boolean(radarFeed && (radarError || !isOnline));
  const radarSummary = !radarFeed
    ? radarError
      ? "Unavailable right now"
      : "Loading sightings"
    : radarFeed.active_clusters > 0
      ? `${radarFeed.active_clusters} batch alert${radarFeed.active_clusters === 1 ? "" : "s"} in Kwara`
      : `No alerts · ${radarFeed.total_tracked_batches} watched`;
  const fieldClass =
    "w-full rounded-xl border border-line-strong bg-card px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-3 outline-none transition-colors focus:border-brand sm:text-[13px]";

  return (
    <div ref={abortOnUnmount} className="min-h-screen overflow-x-clip bg-canvas text-ink">
      <header className="sticky top-0 z-30 border-b border-line bg-canvas">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <a href="#check" className="flex min-w-0 items-center gap-2.5 rounded-xl" aria-label="Komb, go to the pack check">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-deep text-white">
              <KombMark className="h-[18px] w-auto" />
            </span>
            <span className="text-[17px] font-semibold tracking-tight text-ink">Komb</span>
          </a>

          <nav aria-label="Sections" className="hidden items-center gap-1 lg:flex">
            {[
              ["#check", "Check a pack"],
              ["#radar", "LGA radar"],
              ["#guide", "What the answers mean"],
              ["#history", "Recent checks"],
            ].map(([href, label]) => (
              <a
                key={href}
                href={href}
                className="rounded-lg px-3 py-2 text-sm text-ink-2 transition-colors hover:bg-card hover:text-ink"
              >
                {label}
              </a>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            {catalog.sample_data && (
              <span className="hidden rounded-full border border-line px-2.5 py-1 text-xs text-ink-3 sm:inline-flex">
                Sample data
              </span>
            )}
            <span
              data-testid="online-status"
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
                isOnline
                  ? "border-line bg-card text-ink"
                  : "border-caution-line bg-caution-tint text-caution"
              }`}
            >
              {isOnline ? (
                <Wifi className="h-3.5 w-3.5 text-brand" strokeWidth={1.5} />
              ) : (
                <WifiOff className="h-3.5 w-3.5 text-caution" strokeWidth={1.5} />
              )}
              <span>
                {isOnline ? (
                  "Online"
                ) : (
                  <>
                    Offline<span className="hidden sm:inline"> manual mode</span>
                  </>
                )}
              </span>
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-32 pt-5 sm:px-6 md:pb-16 md:pt-8 lg:px-8">
        {catalog.sample_data && (
          <div
            data-testid="sample-data-notice"
            className="mb-5 flex items-start gap-2.5 rounded-2xl border border-line bg-card px-4 py-3 text-xs leading-relaxed text-ink-2 md:mb-8"
          >
            <Info className="mt-px h-3.5 w-3.5 shrink-0 text-ink-3" strokeWidth={1.5} />
            <p>
              <span className="font-medium text-ink">Sample data.</span> Every medicine, company,
              registration number, batch and alert here is fictional, copied from the patterns of
              real 2026 NAFDAC alerts. The NAFDAC reporting contacts and MAS shortcodes are real.
            </p>
          </div>
        )}
        {!isOnline && (
          <div
            role="status"
            className="mb-5 flex items-start gap-2.5 rounded-2xl border border-caution-line bg-caution-tint px-4 py-3 text-xs leading-relaxed text-caution md:mb-8"
          >
            <WifiOff className="mt-px h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
            <p>
              You are offline. Typed-in checks against the alert list, blacklist, registry and label
              rules still work on this device. Photo reading and the Kwara LGA radar come back when
              you reconnect.
            </p>
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-12 lg:items-start lg:gap-8">
          <div className="min-w-0 space-y-6 lg:col-span-7">
            {result && vStyle && (
              <section
                key={result.scan_id}
                ref={revealResult}
                data-testid="verdict-slip"
                data-scan-id={result.scan_id}
                data-verdict={result.verification.verdict}
                data-mode={result.mode_used}
                data-cache-hit={String(Boolean(result.vision_cache_hit))}
                aria-labelledby="result-heading"
                className={`scroll-mt-24 overflow-hidden rounded-panel border shadow-panel motion-safe:animate-rise ${vStyle.card}`}
              >
                <div className="p-5 sm:p-7">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${vStyle.badge}`}>
                        <VerdictIcon className="h-5 w-5" strokeWidth={1.5} />
                      </span>
                      <span className={`text-sm font-medium ${vStyle.heading}`}>{vStyle.label}</span>
                    </div>
                    <span className="font-mono-tabular shrink-0 text-[11px] text-ink-3">{result.scan_id}</span>
                  </div>
                  <h2
                    id="result-heading"
                    data-testid="verdict-headline"
                    tabIndex={-1}
                    className={`mt-4 text-xl font-semibold leading-snug text-balance outline-none sm:text-2xl ${vStyle.heading}`}
                  >
                    {result.verification.headline}
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-ink-2">
                    {result.verification.next_step_summary}
                  </p>
                  {result.verification.verdict === "NO_ALERT_VERIFY_MAS" && (
                    <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-ink-2">
                      <Info className="mt-px h-3.5 w-3.5 shrink-0 text-ink-3" strokeWidth={1.5} />
                      No warning on file means none of the records Komb checked matched this pack. It
                      does not prove the medicine is genuine.
                    </p>
                  )}

                  <div className="mt-5 hidden flex-wrap items-center gap-2 text-[11px] text-ink-2 sm:flex">
                    <span className="rounded-full border border-line bg-card px-2.5 py-1">
                      1. Label read{" "}
                      <span className="font-mono-tabular text-ink">
                        {result.mode_used === "live_vision"
                          ? result.vision_cache_hit
                            ? `cached · ${result.timings_ms.vision_ms}ms`
                            : `${(result.timings_ms.vision_ms / 1000).toFixed(2)}s`
                          : result.mode_used.replace("_", " ")}
                      </span>
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-ink-3" strokeWidth={1.5} />
                    <span className="rounded-full border border-line bg-card px-2.5 py-1">
                      2. 5 deterministic rule checks{" "}
                      <span className="font-mono-tabular text-ink">{result.timings_ms.rules_ms}ms</span>
                    </span>
                    {result.model_used && (
                      <span className="font-mono-tabular ml-auto text-ink-3">{result.model_used}</span>
                    )}
                  </div>
                </div>

                <div className="space-y-4 border-t border-line bg-card p-5 sm:p-7">
                  {result.mode_used === "offline_local" && (
                    <p className="flex items-start gap-2 rounded-2xl bg-raised px-4 py-3 text-xs leading-relaxed text-ink-2">
                      <WifiOff className="mt-px h-3.5 w-3.5 shrink-0 text-ink-3" strokeWidth={1.5} />
                      <span>
                        Checked on this phone because Komb&apos;s server couldn&apos;t be reached. All 5
                        rule checks ran, but this sighting isn&apos;t counted on the LGA radar.
                      </span>
                    </p>
                  )}

                  {result.verification.verdict === "INCOMPLETE_PHOTO" && (
                    <button
                      type="button"
                      onClick={() => backInputRef.current?.click()}
                      className="inline-flex items-center gap-2 rounded-xl bg-info px-4 py-2.5 text-sm font-medium text-on-fill transition-colors hover:bg-info/90"
                    >
                      <ImagePlus className="h-4 w-4" strokeWidth={1.5} />
                      Add back or side photo
                    </button>
                  )}

                  {gbComp && (
                    <div
                      data-testid="greenbook-comparison"
                      data-match={String(gbComp.match)}
                      data-mismatch={gbComp.mismatch ?? ""}
                      className={`rounded-2xl border p-4 ${
                        gbComp.match
                          ? "border-safe-line"
                          : gbComp.mismatch === "maker"
                            ? "border-caution-line"
                            : "border-stop-line"
                      }`}
                    >
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-medium text-ink">
                          Registry 3-way check · <span className="font-mono-tabular">{gbComp.reg_no}</span>
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                            gbComp.match
                              ? "bg-safe-tint text-safe"
                              : gbComp.mismatch === "maker"
                                ? "bg-caution-tint text-caution"
                                : "bg-stop-tint text-stop"
                          }`}
                        >
                          {gbComp.match
                            ? "Matches the record"
                            : gbComp.mismatch === "maker"
                              ? "Maker differs from the record"
                              : "Number belongs to another medicine"}
                        </span>
                      </div>
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        <div className="rounded-xl bg-raised p-3 text-xs">
                          <p className="text-[11px] text-ink-3">Printed on this pack</p>
                          <p className="mt-1 font-medium text-ink">{gbComp.scanned_product}</p>
                          <p className="mt-0.5 text-[11px] text-ink-2">{gbComp.scanned_manufacturer}</p>
                        </div>
                        <div
                          className={`rounded-xl p-3 text-xs ${
                            gbComp.match
                              ? "bg-safe-tint"
                              : gbComp.mismatch === "maker"
                                ? "bg-caution-tint"
                                : "bg-stop-tint"
                          }`}
                        >
                          <p className="text-[11px] text-ink-3">
                            Registered owner in the {catalog.source_labels.registry}
                          </p>
                          <p className="mt-1 font-medium text-ink">{gbComp.official_product}</p>
                          <p className="mt-0.5 text-[11px] text-ink-2">{gbComp.official_manufacturer}</p>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="rounded-2xl border border-line p-4">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                      <span className="text-xs font-medium text-ink">Read from packaging</span>
                      <button
                        type="button"
                        onClick={() => setEditingRead((v) => !v)}
                        className="-my-1.5 inline-flex min-h-8 items-center gap-1 rounded-lg px-1.5 text-xs font-medium text-brand hover:text-brand-hover"
                      >
                        <Pencil className="h-3.5 w-3.5" strokeWidth={1.5} />
                        {editingRead ? "Cancel edit" : "Correct a misread digit"}
                      </button>
                    </div>

                    {!editingRead &&
                      result.extracted.low_confidence_fields &&
                      result.extracted.low_confidence_fields.length > 0 && (
                        <div className="mb-3 rounded-xl border border-caution-line bg-caution-tint px-3 py-2.5 text-xs leading-relaxed text-caution">
                          Glare or blur made{" "}
                          <span className="font-mono-tabular font-medium">
                            {result.extracted.low_confidence_fields.join(", ")}
                          </span>{" "}
                          hard to read clearly. Check those characters on the box and tap{" "}
                          <button
                            type="button"
                            onClick={() => setEditingRead(true)}
                            className="font-medium underline underline-offset-2"
                          >
                            Correct a misread digit
                          </button>{" "}
                          if needed.
                        </div>
                      )}

                    {editingRead ? (
                      <form onSubmit={handleInlineRecheck} className="space-y-2.5">
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <input value={editProduct} onChange={(e) => setEditProduct(e.target.value)} placeholder="Product name" className={fieldClass} />
                          <input value={editNrn} onChange={(e) => setEditNrn(e.target.value)} placeholder="NAFDAC reg no" className={`font-mono-tabular ${fieldClass}`} />
                          <input value={editBatch} onChange={(e) => setEditBatch(e.target.value)} placeholder="Batch no" className={`font-mono-tabular ${fieldClass}`} />
                          <input value={editExp} onChange={(e) => setEditExp(e.target.value)} placeholder="Expiry (e.g. AUG 2027)" className={`font-mono-tabular ${fieldClass}`} />
                          <input value={editMaker} onChange={(e) => setEditMaker(e.target.value)} placeholder="Manufacturer" className={`sm:col-span-2 ${fieldClass}`} />
                        </div>
                        <button
                          type="submit"
                          disabled={loading}
                          className="w-full rounded-xl bg-brand px-4 py-2.5 text-sm font-medium text-on-fill transition-colors hover:bg-brand-hover disabled:opacity-50"
                        >
                          Re-check rules instantly (no extra AI call)
                        </button>
                      </form>
                    ) : (
                      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs sm:grid-cols-3">
                        <div className="col-span-2 sm:col-span-3">
                          <dt className="text-[11px] text-ink-3">Medicine</dt>
                          <dd className="mt-0.5 text-sm font-medium text-ink">{result.extracted.product_name || "Unreadable"}</dd>
                        </div>
                        <div>
                          <dt className="text-[11px] text-ink-3">NAFDAC reg no</dt>
                          <dd className="font-mono-tabular mt-0.5 font-medium text-ink">{result.extracted.nafdac_reg_no || "Not visible"}</dd>
                        </div>
                        <div>
                          <dt className="text-[11px] text-ink-3">Batch no</dt>
                          <dd className="font-mono-tabular mt-0.5 font-medium text-ink">{result.extracted.batch_no || "Not visible"}</dd>
                        </div>
                        <div>
                          <dt className="text-[11px] text-ink-3">Expiry</dt>
                          <dd className="font-mono-tabular mt-0.5 font-medium text-ink">{result.extracted.exp_date || "Unreadable"}</dd>
                        </div>
                        <div className="col-span-2 border-t border-line pt-3 sm:col-span-3">
                          <dt className="text-[11px] text-ink-3">Stated manufacturer</dt>
                          <dd className="mt-0.5 text-ink">{result.extracted.stated_manufacturer || "Unreadable"}</dd>
                        </div>
                      </dl>
                    )}
                  </div>

                  <div className="rounded-2xl border border-line p-4">
                    <p className="mb-1 text-xs font-medium text-ink">What we checked</p>
                    <div className="divide-y divide-line">
                      {result.verification.layers_checked.map((layer) => {
                        const st = layerStatusStyle(layer.status);
                        return (
                          <div key={layer.layer} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                            <span className="text-ink">{layer.label}</span>
                            <span className={`inline-flex shrink-0 items-center gap-1.5 font-medium ${st.text}`}>
                              <span className={`h-2 w-2 rounded-full ${st.dot}`} />
                              {st.label}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <ul className="space-y-2">
                    {result.verification.findings.map((f, idx) => (
                      <li
                        key={`${f.code}-${idx}`}
                        data-testid="finding"
                        data-code={f.code}
                        className="rounded-2xl bg-raised p-4 text-xs"
                      >
                        <p className="text-[13px] font-medium text-ink">{f.title}</p>
                        <p className="mt-1 leading-relaxed text-ink-2">{f.detail}</p>
                        {f.source_url && (
                          <a
                            href={f.source_url}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-1 inline-block py-1.5 text-xs font-medium text-brand underline underline-offset-2 hover:text-brand-hover"
                          >
                            {catalog.sample_data ? "Real NAFDAC alert this sample copies" : "Read official NAFDAC source"}
                          </a>
                        )}
                      </li>
                    ))}
                  </ul>

                  <div className="space-y-3 border-t border-line pt-4">
                    {result.verification.next_actions.mas_sms_route && (
                      <div className="rounded-2xl border border-line p-4">
                        <p className="text-sm font-medium text-ink">
                          Confirm this physical pack with MAS SMS ({result.verification.next_actions.mas_sms_route.vendor})
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-ink-2">
                          {result.verification.next_actions.mas_sms_route.instruction}
                        </p>
                        {result.verification.next_actions.mas_sms_route.sms_uri ? (
                          <a
                            href={result.verification.next_actions.mas_sms_route.sms_uri}
                            className="mt-3 inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-medium text-on-fill transition-colors hover:bg-brand-hover"
                          >
                            <MessageSquare className="h-4 w-4" strokeWidth={1.5} />
                            Open SMS to {result.verification.next_actions.mas_sms_route.shortcode}
                          </a>
                        ) : (
                          <div className="mt-3 flex flex-wrap gap-2">
                            {result.verification.next_actions.mas_sms_route.all_providers.map((p) => (
                              <a
                                key={p.shortcode}
                                href={`sms:${p.shortcode}`}
                                className="font-mono-tabular rounded-xl border border-line-strong bg-raised px-3 py-2 text-xs text-ink transition-colors hover:border-brand"
                              >
                                {p.vendor} {p.shortcode}
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {result.verification.next_actions.nafdac_report_packet && (
                      <div className="rounded-2xl border border-stop-line p-4">
                        <p className="text-sm font-medium text-stop">Send this pack report to NAFDAC</p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => void copyReport(reportText)}
                            className="inline-flex items-center gap-2 rounded-xl bg-stop px-4 py-2.5 text-sm font-medium text-on-fill transition-colors hover:bg-stop/90"
                          >
                            <FileText className="h-4 w-4" strokeWidth={1.5} />
                            <span aria-live="polite">{copiedReport ? "Report copied" : "Copy pre-filled report"}</span>
                          </button>
                          <a
                            href={`mailto:${result.verification.next_actions.nafdac_report_packet.email_to}?subject=${encodeURIComponent(
                              result.verification.next_actions.nafdac_report_packet.subject
                            )}&body=${encodeURIComponent(result.verification.next_actions.nafdac_report_packet.body)}`}
                            className="inline-flex items-center gap-2 rounded-xl border border-line-strong bg-raised px-3.5 py-2.5 text-xs font-medium text-ink transition-colors hover:border-ink-3"
                          >
                            <Mail className="h-4 w-4" strokeWidth={1.5} />
                            Email sf.alert
                          </a>
                          <a
                            href={`tel:${result.verification.next_actions.nafdac_report_packet.phone_complaints}`}
                            className="font-mono-tabular inline-flex items-center gap-2 rounded-xl border border-line-strong bg-raised px-3.5 py-2.5 text-xs font-medium text-ink transition-colors hover:border-ink-3"
                          >
                            <Phone className="h-4 w-4" strokeWidth={1.5} />
                            {result.verification.next_actions.nafdac_report_packet.phone_complaints}
                          </a>
                          <a
                            href={result.verification.next_actions.nafdac_report_packet.med_safety_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-2 rounded-xl border border-line-strong bg-raised px-3.5 py-2.5 text-xs font-medium text-ink transition-colors hover:border-ink-3"
                          >
                            Med Safety portal
                          </a>
                        </div>
                        {copyFailed && (
                          <div className="mt-3">
                            <label htmlFor="nafdac-report-text" className="block text-[11px] text-ink-2">
                              Your phone blocked copying. The report is selected below: press and hold it,
                              then choose Copy.
                            </label>
                            <textarea
                              id="nafdac-report-text"
                              readOnly
                              value={reportText}
                              rows={6}
                              autoFocus
                              onFocus={(e) => e.currentTarget.select()}
                              className="font-mono-tabular mt-1.5 w-full rounded-xl border border-line-strong bg-raised p-3 text-[11px] leading-relaxed text-ink"
                            />
                          </div>
                        )}
                      </div>
                    )}

                    <p className="text-xs leading-relaxed text-ink-3">
                      <span className="font-medium text-ink-2">Already took a dose and feel unwell?</span>{" "}
                      {result.verification.next_actions.adr_sms_route.instruction}
                    </p>

                    <button
                      type="button"
                      onClick={() => scrollToSection(scannerRef.current)}
                      className="flex w-full items-center justify-center gap-2 rounded-xl border border-line-strong bg-raised px-4 py-3 text-sm font-medium text-ink transition-colors hover:border-brand"
                    >
                      <Camera className="h-4 w-4" strokeWidth={1.5} />
                      Check another pack
                    </button>
                  </div>
                </div>
              </section>
            )}

            {uiError && (
              <div key={errorKey(uiError)} data-testid="error-banner">
                <ErrorNotice
                  ref={revealError}
                  error={uiError}
                  secondsLeft={uiError.kind === "rate_limited" ? rateLimitSecondsLeft : 0}
                  onRetry={retryLast}
                  onManual={openManualEntry}
                  onRetake={retakePhoto}
                  onDismiss={() => setUiError(null)}
                />
              </div>
            )}

            {/* The check: on phones an immersive dark screen, on desktops a centred assistant panel */}
            <section
              id="check"
              ref={scannerRef}
              aria-labelledby="check-heading"
              className="relative scroll-mt-24 md:rounded-panel md:border md:border-line md:bg-card md:p-8 md:shadow-panel"
            >
              <div className="relative md:flex md:flex-col md:items-center md:text-center">
                <div className="pointer-events-none absolute -right-10 -top-6 w-40 md:relative md:right-auto md:top-auto md:mb-5 md:w-28">
                  <KombLens active={loading} />
                </div>
                <h1
                  id="check-heading"
                  className="relative max-w-[14ch] text-[32px] font-medium leading-[1.1] tracking-tight text-balance text-ink md:max-w-[18ch] md:text-[40px]"
                >
                  Check a medicine before you take it
                </h1>
                <p className="relative mt-3 max-w-md text-sm leading-relaxed text-pretty text-ink-2 md:text-[15px]">
                  Photograph the front and back of the pack. Komb reads the label, checks it against
                  safety alerts, a blacklist and a drug registry, and tells you what to do next.
                </p>
              </div>

              {/* Phones: three large action cards */}
              <div className="mt-7 grid grid-cols-2 gap-3 md:hidden">
                <button
                  type="button"
                  onClick={openCamera}
                  disabled={loading || !isOnline}
                  className="row-span-2 flex min-h-[188px] flex-col justify-between rounded-tile bg-brand p-4 text-left text-on-fill transition-transform active:scale-[0.98] disabled:opacity-50"
                >
                  <span className="flex items-start justify-between">
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-on-fill/10">
                      <Camera className="h-5 w-5" strokeWidth={1.5} />
                    </span>
                    <ArrowUpRight className="h-5 w-5" strokeWidth={1.5} />
                  </span>
                  <span>
                    <span className="block text-[22px] font-medium leading-tight text-balance">
                      {frontPhoto && !backPhoto ? "Add the back" : "Photograph a pack"}
                    </span>
                    <span className="mt-1 block text-xs opacity-80">
                      {isOnline ? "Front first, then the back" : "Needs a connection"}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={openManualEntry}
                  className="flex min-h-[88px] flex-col justify-between rounded-tile border border-line bg-raised p-3.5 text-left transition-colors active:bg-card"
                >
                  <span className="flex items-start justify-between text-brand">
                    <Keyboard className="h-5 w-5" strokeWidth={1.5} />
                    <ArrowUpRight className="h-4 w-4 text-ink-3" strokeWidth={1.5} />
                  </span>
                  <span className="text-sm font-medium text-ink">Type the details</span>
                </button>
                <a
                  href="#radar"
                  className="flex min-h-[88px] flex-col justify-between rounded-tile border border-line bg-raised p-3.5 transition-colors active:bg-card"
                >
                  <span className="flex items-start justify-between">
                    <Radio
                      className={`h-5 w-5 ${radarFeed && radarFeed.active_clusters > 0 ? "text-stop" : "text-brand"}`}
                      strokeWidth={1.5}
                    />
                    <ArrowUpRight className="h-4 w-4 text-ink-3" strokeWidth={1.5} />
                  </span>
                  <span>
                    <span className="block text-sm font-medium text-ink">LGA radar</span>
                    <span className="block truncate text-[11px] text-ink-3">{radarSummary}</span>
                  </span>
                </a>
              </div>

              {/* Desktops: suggested next steps, like prompts in an assistant */}
              <div className="mt-5 hidden flex-wrap justify-center gap-2 md:flex">
                <button
                  type="button"
                  onClick={openManualEntry}
                  className="inline-flex items-center gap-2 rounded-full border border-line bg-card px-3.5 py-2 text-[13px] text-ink shadow-float transition-colors hover:border-brand"
                >
                  <Keyboard className="h-4 w-4 text-brand" strokeWidth={1.5} />
                  Type the details
                </button>
                <a
                  href="#radar"
                  className="inline-flex items-center gap-2 rounded-full border border-line bg-card px-3.5 py-2 text-[13px] text-ink shadow-float transition-colors hover:border-brand"
                >
                  <Radio className="h-4 w-4 text-brand" strokeWidth={1.5} />
                  {radarFeed && radarFeed.active_clusters > 0 ? radarSummary : "See LGA alerts"}
                </a>
                <a
                  href="#guide"
                  className="inline-flex items-center gap-2 rounded-full border border-line bg-card px-3.5 py-2 text-[13px] text-ink shadow-float transition-colors hover:border-brand"
                >
                  <Info className="h-4 w-4 text-brand" strokeWidth={1.5} />
                  What the answers mean
                </a>
              </div>

              <input
                ref={frontInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => handlePhotoPick("front", e)}
              />
              <input
                ref={backInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => handlePhotoPick("back", e)}
              />

              <div className="mt-6 rounded-tile border border-line bg-card p-3 text-left md:mt-7 md:border-line-strong md:bg-raised">
                <div className="mb-3 flex items-center justify-between gap-3 px-1">
                  <h2 className="text-sm font-medium text-ink">Snap front and back of pack</h2>
                  <span className="font-mono-tabular text-xs text-ink-3">{photoCount}/2 loaded</span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {(
                    [
                      { slot: "front", photo: frontPhoto, set: setFrontPhoto, input: frontInputRef, Icon: Camera, title: "Front panel", hint: "Brand and strength", tag: "1 · Front", alt: "Front label of medicine pack" },
                      { slot: "back", photo: backPhoto, set: setBackPhoto, input: backInputRef, Icon: ImagePlus, title: "Back or side panel", hint: "Reg no, batch, expiry", tag: "2 · Back / side", alt: "Back or side label of medicine pack" },
                    ] as const
                  ).map((s) =>
                    s.photo ? (
                      <div key={s.slot} className="relative overflow-hidden rounded-xl border border-line-strong bg-raised">
                        <img src={s.photo.previewUrl} alt={s.alt} className="h-36 w-full object-cover sm:h-40 md:h-36" />
                        <span className="font-mono-tabular absolute bottom-2 left-2 rounded-md bg-black/70 px-2 py-0.5 text-[11px] font-medium text-white">
                          {s.tag}
                        </span>
                        <button
                          type="button"
                          onClick={() => s.set(null)}
                          className="absolute right-1.5 top-1.5 rounded-lg bg-black/70 p-2 text-white transition-colors hover:bg-black"
                          aria-label={s.slot === "front" ? "Remove front photo" : "Remove back photo"}
                        >
                          <X className="h-3.5 w-3.5" strokeWidth={1.5} />
                        </button>
                      </div>
                    ) : (
                      <button
                        key={s.slot}
                        type="button"
                        disabled={loading || !isOnline}
                        onClick={() => s.input.current?.click()}
                        className="flex h-36 w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line-strong bg-raised p-3 text-center transition-colors hover:border-brand hover:bg-brand-tint disabled:cursor-not-allowed disabled:opacity-50 sm:h-40 md:h-36 md:bg-card"
                      >
                        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-tint text-brand">
                          <s.Icon className="h-4 w-4" strokeWidth={1.5} />
                        </span>
                        <span className="text-sm font-medium text-ink">{s.title}</span>
                        <span className="text-xs text-ink-3">{s.hint}</span>
                      </button>
                    )
                  )}
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:items-center">
                  <div className="relative sm:w-44">
                    <label htmlFor="komb-lga" className="sr-only">
                      Kwara LGA
                    </label>
                    <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" strokeWidth={1.5} />
                    <select
                      id="komb-lga"
                      data-testid="lga-select"
                      value={lga}
                      onChange={(e) => setLga(e.target.value)}
                      className={`appearance-none pl-9 pr-8 ${fieldClass}`}
                    >
                      {catalog.kwara_lgas.map((item) => (
                        <option key={item} value={item}>
                          {item}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" strokeWidth={1.5} />
                  </div>
                  <input
                    type="text"
                    aria-label="Ward or pharmacy area (optional)"
                    placeholder="Ward or area"
                    value={ward}
                    onChange={(e) => setWard(e.target.value)}
                    className={`sm:min-w-0 sm:flex-1 ${fieldClass}`}
                  />
                  <button
                    type="button"
                    data-testid="scan-photos"
                    disabled={loading || photoCount === 0 || !isOnline || rateLimitSecondsLeft > 0}
                    onClick={handleScanPhotos}
                    className="col-span-2 flex items-center justify-center gap-2 rounded-xl bg-brand px-5 py-3 text-sm font-medium text-on-fill transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-45 sm:py-2.5"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
                        Reading the label
                      </>
                    ) : rateLimitSecondsLeft > 0 ? (
                      <>
                        <Clock className="h-4 w-4" strokeWidth={1.5} />
                        Open again in {rateLimitSecondsLeft}s
                      </>
                    ) : (
                      <>
                        <ScanLine className="h-4 w-4" strokeWidth={1.5} />
                        {photoCount === 2 ? "Check both photos" : photoCount === 1 ? "Check photo" : "Add a photo to check"}
                      </>
                    )}
                  </button>
                </div>
              </div>

              {loading && (
                <div className="mt-3 flex items-center justify-center gap-3 text-xs text-ink-2" aria-live="polite">
                  <span>Reading the label, then running 5 rule checks</span>
                  <button
                    type="button"
                    onClick={cancelCheck}
                    className="rounded-md px-2 py-1 font-medium text-ink underline underline-offset-2 hover:text-brand"
                  >
                    Cancel check
                  </button>
                </div>
              )}
            </section>

            <section
              aria-labelledby="samples-heading"
              className="rounded-panel border border-line bg-card p-5 shadow-panel sm:p-7"
            >
              <h2 id="samples-heading" className="text-base font-medium text-ink">
                Try it with sample packs
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-ink-2">
                Fictional packs drawn for this demo. Photos are read live by the AI; test cases skip the
                photo and run the five checks straight away.
              </p>

              <div className="mt-5 flex items-baseline justify-between gap-2">
                <h3 className="text-xs font-medium text-ink">Try sample pack photos</h3>
                <span className="text-[11px] text-ink-3">Read live by the AI</span>
              </div>
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {catalog.sample_photos.map((sample) => (
                  <button
                    key={sample.id}
                    data-testid={`sample-${sample.id}`}
                    type="button"
                    disabled={loading || loadingSampleId !== null}
                    onClick={() => handleLoadOfficialPhoto(sample)}
                    className="flex items-center gap-3 rounded-2xl border border-line bg-raised p-2.5 text-left transition-colors hover:border-brand disabled:opacity-50"
                  >
                    <img
                      src={sample.front_url}
                      alt={sample.label}
                      className="h-12 w-12 shrink-0 rounded-xl border border-line object-cover"
                    />
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-medium text-ink">
                        {loadingSampleId === sample.id ? "Loading photo..." : sample.label}
                      </span>
                      <span className="block truncate text-[11px] text-ink-2">{sample.subtitle}</span>
                    </span>
                  </button>
                ))}
              </div>

              <div className="mt-5 flex items-baseline justify-between gap-2">
                <h3 className="text-xs font-medium text-ink">Instant rule-engine test cases</h3>
                <span className="text-[11px] text-ink-3">Works offline</span>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {catalog.fixtures.map((f) => (
                  <button
                    key={f.id}
                    data-testid={`fixture-${f.id}`}
                    type="button"
                    disabled={loading}
                    onClick={() => handleFixture(f.id)}
                    className="rounded-2xl border border-line bg-raised px-3 py-2.5 text-left transition-colors hover:border-brand disabled:opacity-50"
                  >
                    <span className="block truncate text-xs font-medium text-ink">{f.label}</span>
                    <span className="block truncate text-[11px] text-ink-3">{f.subtitle}</span>
                  </button>
                ))}
              </div>
            </section>

            <section
              ref={manualRef}
              id="manual"
              className="scroll-mt-24 rounded-panel border border-line bg-card p-2 shadow-panel"
            >
              <button
                type="button"
                onClick={() => setShowManual((v) => !v)}
                aria-expanded={showManual}
                className="flex min-h-14 w-full items-center justify-between gap-3 rounded-tile px-3 py-3 text-left transition-colors hover:bg-raised sm:px-5"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-tint text-brand">
                    <Keyboard className="h-4 w-4" strokeWidth={1.5} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-ink">
                      Cut blister strip or offline? Enter pack details manually
                    </span>
                    <span className="block text-xs text-ink-3">Checked on this device when there is no signal</span>
                  </span>
                </span>
                {showManual ? (
                  <ChevronUp className="h-4 w-4 shrink-0 text-ink-3" strokeWidth={1.5} />
                ) : (
                  <ChevronDown className="h-4 w-4 shrink-0 text-ink-3" strokeWidth={1.5} />
                )}
              </button>

              {showManual && (
                <form onSubmit={handleManualSubmit} className="space-y-3 px-3 pb-3 pt-2 sm:px-5 sm:pb-5">
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <input value={manualName} onChange={(e) => setManualName(e.target.value)} placeholder="Product name" className={fieldClass} />
                    <input value={manualIngredient} onChange={(e) => setManualIngredient(e.target.value)} placeholder="Active ingredient" className={fieldClass} />
                    <input value={manualRegNo} onChange={(e) => setManualRegNo(e.target.value)} placeholder="NAFDAC reg no (e.g. C7-2041)" className={`font-mono-tabular ${fieldClass}`} />
                    <input value={manualBatchNo} onChange={(e) => setManualBatchNo(e.target.value)} placeholder="Batch no (e.g. PQ600)" className={`font-mono-tabular ${fieldClass}`} />
                    <input value={manualMaker} onChange={(e) => setManualMaker(e.target.value)} placeholder="Manufacturer or marketer" className={fieldClass} />
                    <input value={manualExp} onChange={(e) => setManualExp(e.target.value)} placeholder="Expiry (AUG 2027, 08/27, 2027-08)" className={`font-mono-tabular ${fieldClass}`} />
                    <select
                      aria-label="Factory address on the pack"
                      value={manualHasAddress}
                      onChange={(e) => setManualHasAddress(e.target.value as "unknown" | "yes" | "no")}
                      className={fieldClass}
                    >
                      <option value="unknown">Factory address status</option>
                      <option value="yes">Physical street address printed</option>
                      <option value="no">Missing physical street address</option>
                    </select>
                    <select
                      aria-label="Scratch panel on the pack"
                      value={manualHasMas}
                      onChange={(e) => setManualHasMas(e.target.value as "unknown" | "yes" | "no")}
                      className={fieldClass}
                    >
                      <option value="unknown">MAS scratch panel status</option>
                      <option value="yes">Silver scratch panel present</option>
                      <option value="no">No scratch panel</option>
                    </select>
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-xl bg-brand px-4 py-3 text-sm font-medium text-on-fill transition-colors hover:bg-brand-hover disabled:opacity-50"
                  >
                    Check against NAFDAC rules
                  </button>
                </form>
              )}
            </section>
          </div>

          <aside className="min-w-0 space-y-6 lg:col-span-5">
            <section
              ref={radarRef}
              id="radar"
              aria-labelledby="radar-heading"
              className="scroll-mt-24 rounded-panel border border-line bg-card p-5 shadow-panel sm:p-7"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-tint text-brand">
                    <Radio className="h-4 w-4" strokeWidth={1.5} />
                  </span>
                  <div className="min-w-0">
                    <h2 id="radar-heading" className="text-base font-medium text-ink">
                      Kwara LGA radar
                    </h2>
                    <p className="text-xs text-ink-3">Last 48 hours, all phones</p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={radarLoading}
                  onClick={() => void refreshRadarFeed()}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-line-strong bg-raised px-3 py-2 text-xs font-medium text-ink transition-colors hover:border-brand disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${radarLoading ? "animate-spin" : ""}`} strokeWidth={1.5} />
                  Refresh
                </button>
              </div>

              <p className="mt-4 text-xs leading-relaxed text-ink-2">
                When 3 different phones flag the same batch within 48 hours, every phone in that LGA sees
                an alert.
                {radarFeed && radarUpdatedAt && (
                  <span className="font-mono-tabular text-ink-3"> Updated {formatClock(radarUpdatedAt)}.</span>
                )}
              </p>

              {radarStale && (
                <p
                  role="status"
                  className="mt-3 flex items-start gap-2 rounded-xl border border-line-strong bg-raised px-3 py-2.5 text-[11px] leading-relaxed text-ink-2"
                >
                  <WifiOff className="mt-px h-3.5 w-3.5 shrink-0 text-ink-3" strokeWidth={1.5} />
                  <span>
                    {isOnline ? "Couldn't refresh the radar." : "You're offline."} These counts are from{" "}
                    {radarUpdatedAt ? formatClock(radarUpdatedAt) : "earlier"}, so newer sightings may be
                    missing.
                  </span>
                </p>
              )}

              {!radarFeed ? (
                radarError ? (
                  <div role="status" className="mt-4 rounded-2xl border border-line-strong bg-raised p-4 text-xs text-ink-2">
                    <p className="font-medium text-ink">The radar couldn&apos;t load</p>
                    <p className="mt-1 leading-relaxed">
                      Sightings from other phones aren&apos;t shown. That doesn&apos;t mean there are none in
                      your LGA. Your own checks still work.
                    </p>
                    <button
                      type="button"
                      onClick={() => void refreshRadarFeed()}
                      disabled={radarLoading || !isOnline}
                      className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-line-strong bg-card px-3 py-2 text-xs font-medium text-ink transition-colors hover:border-brand disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${radarLoading ? "animate-spin" : ""}`} strokeWidth={1.5} />
                      Try again
                    </button>
                  </div>
                ) : (
                  <div className="mt-4 rounded-2xl bg-raised p-4 text-center text-xs text-ink-3" aria-busy="true">
                    Loading the latest sightings…
                  </div>
                )
              ) : (
                <>
                  <div className={`mt-4 grid grid-cols-2 gap-2.5 ${radarStale ? "opacity-70" : ""}`}>
                    <div className="rounded-2xl bg-raised p-4">
                      <p className="text-[11px] text-ink-3">Active LGA alerts</p>
                      <p
                        data-testid="radar-active-clusters"
                        className={`font-mono-tabular mt-1 text-2xl font-medium ${radarFeed.active_clusters > 0 ? "text-stop" : "text-ink"}`}
                      >
                        {radarFeed.active_clusters}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-raised p-4">
                      <p className="text-[11px] text-ink-3">Batches watched, 48 h</p>
                      <p className="font-mono-tabular mt-1 text-2xl font-medium text-ink">
                        {radarFeed.total_tracked_batches}
                      </p>
                    </div>
                  </div>

                  {radarFeed.items.length === 0 ? (
                    <p className="mt-3 rounded-2xl border border-dashed border-line-strong p-4 text-center text-xs leading-relaxed text-ink-3">
                      No flagged batches in the last 48 hours. To watch a cluster form, run the radar test
                      case on three different phones.
                    </p>
                  ) : (
                    <ul className="mt-3 space-y-2">
                      {radarFeed.items.slice(0, 8).map((item) => {
                        const pct = Math.min(100, Math.round((item.unique_sightings_48h / item.threshold) * 100));
                        return (
                          <li
                            key={item.key}
                            data-testid="radar-item"
                            data-batch={item.batch}
                            data-cluster={String(item.cluster_active)}
                            className={`rounded-2xl border p-3.5 ${
                              item.cluster_active ? "border-stop-line bg-stop-tint" : "border-line bg-raised"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="truncate text-xs font-medium text-ink">
                                  {item.lga} · Batch <span className="font-mono-tabular">{item.batch}</span>
                                </p>
                                <p className="mt-0.5 truncate text-[11px] text-ink-2">
                                  {item.product}
                                  {item.wards.length > 0 ? ` · ${item.wards.join(", ")}` : ""}
                                </p>
                              </div>
                              <span
                                className={`font-mono-tabular shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                                  item.cluster_active ? "bg-stop text-on-fill" : "border border-line bg-card text-ink"
                                }`}
                              >
                                {item.unique_sightings_48h}/{item.threshold} phones
                              </span>
                            </div>
                            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-line">
                              <div
                                className={`h-full rounded-full ${item.cluster_active ? "bg-stop" : "bg-brand"}`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </>
              )}

              <p className="mt-4 text-[11px] leading-relaxed text-ink-3">
                These are community sightings, not confirmed alerts. A cluster is a reason to check a pack
                closely, not proof that it is fake.
              </p>
            </section>

            <section
              id="guide"
              aria-labelledby="guide-heading"
              className="scroll-mt-24 rounded-panel border border-line bg-card p-5 shadow-panel sm:p-7"
            >
              <h2 id="guide-heading" className="text-base font-medium text-ink">
                What the answers mean
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-ink-2">
                Komb checks what is printed on a pack against records. It never certifies a medicine as
                genuine.
              </p>
              <ul className="mt-4 space-y-3.5">
                {VERDICT_GUIDE.map((g) => {
                  const p = verdictPalette(g.verdict);
                  return (
                    <li key={g.verdict} className="flex items-start gap-3">
                      <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${p.soft}`}>
                        <p.Icon className="h-4 w-4" strokeWidth={1.5} />
                      </span>
                      <span className="min-w-0">
                        <span className={`block text-[13px] font-medium ${p.heading}`}>{p.label}</span>
                        <span className="mt-0.5 block text-xs leading-relaxed text-ink-2">{g.text}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
              <div className="mt-5 rounded-2xl bg-raised p-4">
                <p className="text-xs font-medium text-ink">Scratch-code check (MAS)</p>
                <p className="mt-1 text-xs leading-relaxed text-ink-2">
                  If the pack has a silver scratch panel, scratch it and text the code to the provider
                  printed beside it:
                </p>
                <ul className="font-mono-tabular mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink">
                  {catalog.mas_vendors.map((v) => (
                    <li key={`${v.vendor}-${v.shortcode}`}>
                      {v.vendor} {v.shortcode}
                    </li>
                  ))}
                </ul>
              </div>
            </section>

            <section
              id="history"
              aria-labelledby="history-heading"
              className="scroll-mt-24 rounded-panel border border-line bg-card p-5 shadow-panel sm:p-7"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 id="history-heading" className="text-base font-medium text-ink">
                    Recent checks
                  </h2>
                  <p className="mt-0.5 text-xs text-ink-2">
                    <span data-testid="ledger-count" className="font-mono-tabular">{logs.length}</span> checks
                    saved on this device
                  </p>
                </div>
                {logs.length > 0 && (
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleExportCsv}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-line-strong bg-raised px-3 py-2 text-xs font-medium text-ink transition-colors hover:border-brand"
                    >
                      <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
                      CSV
                    </button>
                    <button
                      type="button"
                      onClick={handleClearLogs}
                      className="inline-flex items-center rounded-xl border border-line-strong bg-raised p-2 text-ink-3 transition-colors hover:border-stop hover:text-stop"
                      aria-label="Clear scan log"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                    </button>
                  </div>
                )}
              </div>

              {logs.length === 0 ? (
                <p className="mt-4 rounded-2xl border border-dashed border-line-strong p-4 text-center text-xs leading-relaxed text-ink-3">
                  No checks yet. Each pack you check is saved here, on this device only, and can be
                  exported as a CSV pharmacy intake log.
                </p>
              ) : (
                <ul className="mt-4 max-h-96 space-y-2 overflow-y-auto">
                  {logs.map((item) => {
                    const badge = logBadge(item.verdict);
                    return (
                      <li key={item.scan_id} className="rounded-2xl bg-raised p-3.5 text-xs">
                        <div className="flex items-start justify-between gap-3">
                          <p className="min-w-0 truncate text-[13px] font-medium text-ink">{item.product_name}</p>
                          <span className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-medium ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </div>
                        <p className="font-mono-tabular mt-1 break-words text-[11px] text-ink-3">
                          {formatLogTime(item.scanned_at)} · {item.nafdac_reg_no || "No reg no"} ·{" "}
                          {item.batch_no || "No batch"} · {item.lga}
                        </p>
                        {item.top_flag && <p className="mt-1 break-words text-[11px] text-ink-2">{item.top_flag}</p>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <footer className="px-1 text-[11px] leading-relaxed text-ink-3">
              <p className="font-medium text-ink-2">
                {catalog.sample_data ? "Sample dataset (fictional records)" : "Offline regulatory subset"}
              </p>
              <p className="font-mono-tabular mt-1">
                {catalog.counts.nafdac_alerts} alerts · {catalog.counts.blacklisted_manufacturers} blacklisted
                firms · {catalog.counts.greenbook_records} registry records · {catalog.counts.mas_vendors} MAS
                shortcodes
              </p>
              <p className="mt-1.5">
                Komb checks packaging against safety alerts and registry records. It never certifies a
                medicine as genuine from a photo.
              </p>
            </footer>
          </aside>
        </div>
      </main>

      {/* Phones: thumb-reach navigation */}
      <nav aria-label="Quick navigation" className="fixed inset-x-3 bottom-3 z-30 md:hidden">
        <div className="grid grid-cols-4 rounded-2xl border border-line bg-raised p-1.5 shadow-float">
          <a href="#check" className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-[11px] text-ink-2 active:bg-card">
            <ScanLine className="h-5 w-5 text-brand" strokeWidth={1.5} />
            Check
          </a>
          <button type="button" onClick={openManualEntry} className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-[11px] text-ink-2 active:bg-card">
            <Keyboard className="h-5 w-5" strokeWidth={1.5} />
            Type
          </button>
          <a href="#radar" className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-[11px] text-ink-2 active:bg-card">
            <Radio className="h-5 w-5" strokeWidth={1.5} />
            Radar
          </a>
          <a href="#history" className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-[11px] text-ink-2 active:bg-card">
            <History className="h-5 w-5" strokeWidth={1.5} />
            History
          </a>
        </div>
      </nav>
    </div>
  );
}
