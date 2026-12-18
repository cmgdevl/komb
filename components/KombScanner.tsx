"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  FileText,
  ImagePlus,
  Loader2,
  Mail,
  MapPin,
  MessageSquare,
  Pencil,
  Phone,
  Radio,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Wifi,
  WifiOff,
  X,
  XCircle,
} from "lucide-react";
import { ErrorNotice } from "@/components/ErrorNotice";
import { KombMark } from "@/components/KombMark";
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

interface ActiveRadarFeedItem {
  key: string;
  lga: string;
  batch: string;
  product: string;
  unique_sightings_48h: number;
  threshold: number;
  cluster_active: boolean;
  wards: string[];
  last_seen_iso: string;
}

interface RadarFeedResponse {
  backend: string;
  timestamp?: string;
  active_clusters: number;
  total_tracked_batches: number;
  items: ActiveRadarFeedItem[];
}

interface CapturedPhoto extends ImagePayloadItem {
  previewUrl: string;
  slot: "front" | "back";
}

const LOGS_STORAGE_KEY = "komb_recent_scans_v2";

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
const DEVICE_STORAGE_KEY = "komb_anon_device_id_v1";

function getOrCreateDeviceId(): string {
  if (typeof window === "undefined") return "ssr-device";
  try {
    const existing = localStorage.getItem(DEVICE_STORAGE_KEY);
    if (existing && existing.length >= 8) return existing;
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(DEVICE_STORAGE_KEY, generated);
    return generated;
  } catch {
    return `ephemeral-${Date.now().toString(36)}`;
  }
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
        stripe: "bg-stop",
        badge: "bg-stop text-white",
        heading: "text-stop",
        label: "Stop — do not take",
        Icon: ShieldAlert,
      };
    case "CAUTION_CHECK_FURTHER":
      return {
        card: "border-caution-line bg-caution-tint",
        stripe: "bg-caution",
        badge: "bg-caution text-white",
        heading: "text-caution",
        label: "Pause — check closely",
        Icon: AlertTriangle,
      };
    case "INCOMPLETE_PHOTO":
      return {
        card: "border-line-strong bg-card",
        stripe: "bg-info",
        badge: "bg-info text-white",
        heading: "text-info",
        label: "Need back or side photo",
        Icon: ImagePlus,
      };
    default:
      return {
        card: "border-safe-line bg-safe-tint",
        stripe: "bg-safe",
        badge: "bg-safe text-white",
        heading: "text-safe",
        label: "No NAFDAC warning on file",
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
  const [deviceId, setDeviceId] = useState<string>("");
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(false);
  const [loadingSampleId, setLoadingSampleId] = useState<string | null>(null);
  const [uiError, setUiError] = useState<ScanUiError | null>(null);
  const [rateLimitUntil, setRateLimitUntil] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [result, setResult] = useState<ScanResponse | null>(null);
  const [logs, setLogs] = useState<ClientLogRecord[]>([]);
  const [radarFeed, setRadarFeed] = useState<RadarFeedResponse | null>(null);
  const [radarLoading, setRadarLoading] = useState<boolean>(false);
  const [radarError, setRadarError] = useState<boolean>(false);
  const [radarUpdatedAt, setRadarUpdatedAt] = useState<number | null>(null);
  const [showManual, setShowManual] = useState<boolean>(false);
  const [copiedReport, setCopiedReport] = useState<boolean>(false);
  const [copyFailed, setCopyFailed] = useState<boolean>(false);

  const errorRef = useRef<HTMLDivElement | null>(null);
  const resultRef = useRef<HTMLElement | null>(null);
  const resultHeadingRef = useRef<HTMLHeadingElement | null>(null);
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

  const refreshRadarFeed = useCallback(async () => {
    setRadarLoading(true);
    try {
      const res = await fetch("/api/radar", { cache: "no-store" });
      const data = res.ok ? ((await readJsonSafely(res)) as RadarFeedResponse | undefined) : undefined;
      if (data && Array.isArray(data.items)) {
        setRadarFeed(data);
        setRadarError(false);
        const stamp = data.timestamp ? Date.parse(data.timestamp) : NaN;
        setRadarUpdatedAt(Number.isFinite(stamp) ? stamp : Date.now());
      } else {
        // Keep the last good feed, but say it is out of date instead of showing it as live.
        setRadarError(true);
      }
    } catch {
      setRadarError(true);
    } finally {
      setRadarLoading(false);
    }
  }, []);

  useEffect(() => {
    setIsOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    setDeviceId(getOrCreateDeviceId());

    const onOnline = () => {
      setIsOnline(true);
      void refreshRadarFeed();
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    try {
      const saved = localStorage.getItem(LOGS_STORAGE_KEY);
      if (saved) setLogs(JSON.parse(saved) as ClientLogRecord[]);
    } catch {
      // ignore corrupted storage
    }

    void refreshRadarFeed();

    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }

    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [refreshRadarFeed]);

  // Bring a new error into view: the action that caused it may be far down the page on a phone.
  useEffect(() => {
    if (!uiError) return;
    const el = errorRef.current;
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.focus({ preventScroll: true });
  }, [uiError]);

  // Show each new result. On a phone the result appears at the top of the page while the
  // button that produced it can be two or more screens further down.
  const resultId = result?.scan_id;
  useEffect(() => {
    if (!resultId) return;
    const el = resultRef.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top;
    if (top < 0 || top > window.innerHeight * 0.4) {
      el.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
    }
    resultHeadingRef.current?.focus({ preventScroll: true });
  }, [resultId]);

  // Rate-limit countdown.
  useEffect(() => {
    if (!rateLimitUntil) return;
    const id = window.setInterval(() => {
      const t = Date.now();
      setNowMs(t);
      if (t >= rateLimitUntil) {
        setRateLimitUntil(null);
        window.clearInterval(id);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [rateLimitUntil]);

  // Abort an in-flight check if the page goes away.
  useEffect(() => () => abortRef.current?.abort(), []);

  function syncInlineEditor(scanRes: ScanResponse) {
    setEditingRead(false);
    setEditProduct(scanRes.extracted.product_name || "");
    setEditNrn(scanRes.extracted.nafdac_reg_no || "");
    setEditBatch(scanRes.extracted.batch_no || "");
    setEditExp(scanRes.extracted.exp_date || "");
    setEditMaker(scanRes.extracted.stated_manufacturer || "");
  }

  function persistLog(record: ClientLogRecord) {
    setLogs((prev) => {
      const next = [record, ...prev].slice(0, 50);
      try {
        localStorage.setItem(LOGS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore quota errors
      }
      return next;
    });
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
      persistLog(localRes.record_for_client_log);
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
          device_id: deviceId || getOrCreateDeviceId(),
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
          setRateLimitUntil(Date.now() + failure.retryAfterSeconds * 1000);
          setNowMs(Date.now());
        }
        setUiError(failure);
        return;
      }

      setResult(data);
      syncInlineEditor(data);
      persistLog(data.record_for_client_log);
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
    setLogs([]);
    try {
      localStorage.removeItem(LOGS_STORAGE_KEY);
    } catch {
      // ignore
    }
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

  const rateLimitSecondsLeft = rateLimitUntil ? Math.max(0, Math.ceil((rateLimitUntil - nowMs) / 1000)) : 0;
  const reportText = result?.verification.next_actions.nafdac_report_packet
    ? `${result.verification.next_actions.nafdac_report_packet.subject}\n\n${result.verification.next_actions.nafdac_report_packet.body}`
    : "";
  const vStyle = result ? verdictPalette(result.verification.verdict) : null;
  const VerdictIcon = vStyle?.Icon ?? ShieldCheck;
  const photoCount = (frontPhoto ? 1 : 0) + (backPhoto ? 1 : 0);
  const gbComp = result?.verification.greenbook_comparison;

  return (
    <div className="min-h-screen bg-canvas text-ink">
      {/* Clinical Top Bar */}
      <header className="border-b border-line bg-card">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand text-white">
              <KombMark className="h-[18px] w-auto" />
            </div>
            <div>
              <div className="flex items-baseline gap-2">
                <h1 className="text-base font-semibold tracking-tight text-ink">Komb</h1>
                <span className="font-mono-tabular hidden text-xs text-ink-3 sm:inline">
                  NAFDAC {catalog.dataset_version}
                </span>
              </div>
              <p className="text-xs text-ink-2">
                Check any medicine pack before taking it
              </p>
            </div>
          </div>

          <span
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium ${
              isOnline
                ? "border-line bg-canvas text-ink"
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
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
        {!isOnline && (
          <div className="mb-6 rounded-xl border border-caution-line bg-caution-tint px-4 py-3 text-xs text-caution">
            You are offline. Manual entry and all 5 NAFDAC rule checks still work on this device;
            camera OCR and the live Kwara LGA radar will reconnect automatically.
          </div>
        )}

        {/* Phones: the radar panel sits below the whole scanner, so surface its headline here */}
        {(radarFeed || radarError) && (
          <button
            type="button"
            onClick={() => scrollToSection(radarRef.current)}
            className={`mb-4 flex w-full items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left text-xs transition-colors lg:hidden ${
              radarFeed && radarFeed.active_clusters > 0
                ? "border-stop-line bg-stop-tint text-stop hover:border-stop"
                : "border-line bg-card text-ink-2 hover:border-brand"
            }`}
          >
            <Radio
              className={`h-4 w-4 shrink-0 ${
                radarFeed && radarFeed.active_clusters > 0 ? "text-stop" : "text-brand"
              }`}
              strokeWidth={1.5}
            />
            <span className="min-w-0 flex-1">
              {!radarFeed ? (
                "Kwara LGA radar is unavailable right now"
              ) : radarFeed.active_clusters > 0 ? (
                <span className="font-semibold">
                  {radarFeed.active_clusters} suspect batch alert
                  {radarFeed.active_clusters === 1 ? "" : "s"} in Kwara LGAs
                </span>
              ) : (
                <>
                  <span className="font-medium text-ink">No LGA alerts in 48 h</span>
                  {" · "}
                  {radarFeed.total_tracked_batches} batch
                  {radarFeed.total_tracked_batches === 1 ? "" : "es"} watched
                </>
              )}
              {radarFeed && (radarError || !isOnline) ? " · may be out of date" : ""}
            </span>
            <span className="shrink-0 font-medium text-brand">View</span>
          </button>
        )}

        <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
          {/* LEFT COLUMN (7 cols): Inspection Workbench & Human Verdict Slip */}
          <div className="min-w-0 space-y-6 lg:col-span-7">
            {/* Active Triage Verdict Slip (Positioned at Top When Ready so Answer is Immediate) */}
            {result && vStyle && (
              <section
                ref={resultRef}
                aria-labelledby="result-heading"
                className={`scroll-mt-4 overflow-hidden rounded-2xl border ${vStyle.card}`}
              >
                <div className={`h-1.5 w-full ${vStyle.stripe}`} />
                <div className="p-5">
                  {/* 1. Clear, Warm Human Decision */}
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <VerdictIcon
                        className={`h-5 w-5 shrink-0 ${vStyle.heading}`}
                        strokeWidth={1.5}
                      />
                      <span
                        className={`inline-block whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ${vStyle.badge}`}
                      >
                        {vStyle.label}
                      </span>
                    </div>
                    <span className="font-mono-tabular shrink-0 text-[11px] text-ink-3">
                      {result.scan_id}
                    </span>
                  </div>
                  <div className="sm:pl-8">
                    <h2
                      id="result-heading"
                      ref={resultHeadingRef}
                      tabIndex={-1}
                      className={`mt-2.5 text-base font-semibold leading-snug outline-none ${vStyle.heading}`}
                    >
                      {result.verification.headline}
                    </h2>
                    <p className="mt-1.5 text-xs leading-relaxed text-ink-2">
                      {result.verification.next_step_summary}
                    </p>
                  </div>

                  {/* 2. Live 2-Stage Split Proof (Efficiency & Architecture SEEN, Not Sold) */}
                  <div className="mt-4 hidden flex-wrap items-center gap-2 rounded-xl border border-line bg-card px-3.5 sm:flex py-2.5 text-[11px] text-ink-2">
                    <span className="font-medium text-ink">
                      1. Label read (
                      <span className="font-mono-tabular">
                        {result.mode_used === "live_vision"
                          ? result.vision_cache_hit
                            ? `cached · ${result.timings_ms.vision_ms}ms`
                            : `${(result.timings_ms.vision_ms / 1000).toFixed(2)}s`
                          : result.mode_used.replace("_", " ")}
                      </span>
                      )
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-ink-3" strokeWidth={1.5} />
                    <span className="font-medium text-ink">
                      2. 5 NAFDAC deterministic rules (
                      <span className="font-mono-tabular">{result.timings_ms.rules_ms}ms</span>)
                    </span>
                    {result.model_used && (
                      <span className="font-mono-tabular ml-auto text-ink-3">
                        {result.model_used}
                      </span>
                    )}
                  </div>

                  {result.mode_used === "offline_local" && (
                    <p className="mt-3 flex items-start gap-2 rounded-xl border border-line bg-card px-3.5 py-2.5 text-[11px] leading-relaxed text-ink-2">
                      <WifiOff className="mt-px h-3.5 w-3.5 shrink-0 text-ink-3" strokeWidth={1.5} />
                      <span>
                        Checked on this phone because Komb&apos;s server couldn&apos;t be reached. All 5
                        NAFDAC rules ran, but this sighting isn&apos;t counted on the LGA radar.
                      </span>
                    </p>
                  )}

                  {result.verification.verdict === "INCOMPLETE_PHOTO" && (
                    <button
                      type="button"
                      onClick={() => backInputRef.current?.click()}
                      className="mt-4 inline-flex items-center gap-2 rounded-lg bg-info px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-info/90"
                    >
                      <ImagePlus className="h-4 w-4" strokeWidth={1.5} />
                      Add back or side photo
                    </button>
                  )}

                  {/* 3. Side-by-Side NAFDAC Greenbook Comparator (Visual Proof of Cloned vs Genuine) */}
                  {gbComp && (
                    <div
                      className={`mt-4 rounded-xl border p-3.5 ${
                        gbComp.match
                          ? "border-safe-line bg-card"
                          : "border-stop-line bg-card"
                      }`}
                    >
                      <div className="mb-2.5 flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-ink">
                          Greenbook 3-way check ·{" "}
                          <span className="font-mono-tabular">{gbComp.reg_no}</span>
                        </span>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                            gbComp.match
                              ? "bg-safe-tint text-safe"
                              : "bg-stop-tint text-stop"
                          }`}
                        >
                          {gbComp.match ? "Matched official record" : "Cloned number mismatch"}
                        </span>
                      </div>
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        <div className="rounded-lg border border-line bg-canvas p-2.5 text-xs">
                          <p className="text-[11px] text-ink-3">Printed on this pack</p>
                          <p className="mt-1 font-medium text-ink">{gbComp.scanned_product}</p>
                          <p className="mt-0.5 text-[11px] text-ink-2">
                            {gbComp.scanned_manufacturer}
                          </p>
                        </div>
                        <div
                          className={`rounded-lg border p-2.5 text-xs ${
                            gbComp.match
                              ? "border-safe-line bg-safe-tint/50"
                              : "border-stop-line bg-stop-tint/70"
                          }`}
                        >
                          <p className="text-[11px] text-ink-3">
                            Official NAFDAC Greenbook owner
                          </p>
                          <p className="mt-1 font-medium text-ink">
                            {gbComp.official_product}
                          </p>
                          <p className="mt-0.5 text-[11px] text-ink-2">
                            {gbComp.official_manufacturer}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* 4. What Was Read — With 1-Tap Inline Correction + Instant Rule Re-Check */}
                  <div className="mt-4 rounded-xl border border-line bg-card p-3.5">
                    <div className="mb-2.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                      <span className="text-xs font-medium text-ink">
                        Read from packaging
                      </span>
                      <button
                        type="button"
                        onClick={() => setEditingRead((v) => !v)}
                        className="-my-1.5 inline-flex min-h-8 items-center gap-1 rounded-md px-1 text-[11px] font-medium text-brand hover:text-brand-hover"
                      >
                        <Pencil className="h-3.5 w-3.5" strokeWidth={1.5} />
                        {editingRead ? "Cancel edit" : "Correct a misread digit"}
                      </button>
                    </div>

                    {!editingRead &&
                      result.extracted.low_confidence_fields &&
                      result.extracted.low_confidence_fields.length > 0 && (
                        <div className="mb-3 rounded-lg border border-caution-line bg-caution-tint px-3 py-2 text-[11px] text-caution">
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
                          <input
                            value={editProduct}
                            onChange={(e) => setEditProduct(e.target.value)}
                            placeholder="Product name"
                            className="rounded-lg border border-line-strong bg-canvas px-2.5 py-1.5 text-xs text-ink outline-none focus:border-brand focus:bg-card"
                          />
                          <input
                            value={editNrn}
                            onChange={(e) => setEditNrn(e.target.value)}
                            placeholder="NAFDAC reg no"
                            className="font-mono-tabular rounded-lg border border-line-strong bg-canvas px-2.5 py-1.5 text-xs text-ink outline-none focus:border-brand focus:bg-card"
                          />
                          <input
                            value={editBatch}
                            onChange={(e) => setEditBatch(e.target.value)}
                            placeholder="Batch no"
                            className="font-mono-tabular rounded-lg border border-line-strong bg-canvas px-2.5 py-1.5 text-xs text-ink outline-none focus:border-brand focus:bg-card"
                          />
                          <input
                            value={editExp}
                            onChange={(e) => setEditExp(e.target.value)}
                            placeholder="Expiry (e.g. AUG 2027)"
                            className="font-mono-tabular rounded-lg border border-line-strong bg-canvas px-2.5 py-1.5 text-xs text-ink outline-none focus:border-brand focus:bg-card"
                          />
                          <input
                            value={editMaker}
                            onChange={(e) => setEditMaker(e.target.value)}
                            placeholder="Manufacturer"
                            className="sm:col-span-2 rounded-lg border border-line-strong bg-canvas px-2.5 py-1.5 text-xs text-ink outline-none focus:border-brand focus:bg-card"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={loading}
                          className="w-full rounded-lg bg-brand px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-brand-hover disabled:opacity-50"
                        >
                          Re-check rules instantly (no extra AI call)
                        </button>
                      </form>
                    ) : (
                      <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-3">
                        <div className="col-span-2 sm:col-span-3">
                          <span className="text-[11px] text-ink-3">Medicine</span>
                          <p className="font-medium text-ink">
                            {result.extracted.product_name || "Unreadable"}
                          </p>
                        </div>
                        <div>
                          <span className="text-[11px] text-ink-3">NAFDAC reg no</span>
                          <p className="font-mono-tabular font-medium text-ink">
                            {result.extracted.nafdac_reg_no || "Not visible"}
                          </p>
                        </div>
                        <div>
                          <span className="text-[11px] text-ink-3">Batch no</span>
                          <p className="font-mono-tabular font-medium text-ink">
                            {result.extracted.batch_no || "Not visible"}
                          </p>
                        </div>
                        <div>
                          <span className="text-[11px] text-ink-3">Expiry</span>
                          <p className="font-mono-tabular font-medium text-ink">
                            {result.extracted.exp_date || "Unreadable"}
                          </p>
                        </div>
                        <div className="col-span-2 sm:col-span-3 border-t border-line pt-2">
                          <span className="text-[11px] text-ink-3">Stated manufacturer</span>
                          <p className="text-ink">
                            {result.extracted.stated_manufacturer || "Unreadable"}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 5. Plain-English Findings & 5-Layer Status Ledger */}
                  <div className="mt-4 rounded-xl border border-line bg-card p-3.5">
                    <p className="mb-2 text-xs font-medium text-ink">What we checked</p>
                    <div className="divide-y divide-line">
                      {result.verification.layers_checked.map((layer) => {
                        const st = layerStatusStyle(layer.status);
                        return (
                          <div
                            key={layer.layer}
                            className="flex items-center justify-between py-2 text-xs"
                          >
                            <span className="text-ink">{layer.label}</span>
                            <span className={`inline-flex items-center gap-1.5 font-medium ${st.text}`}>
                              <span className={`h-2 w-2 rounded-full ${st.dot}`} />
                              {st.label}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <ul className="mt-4 space-y-2">
                    {result.verification.findings.map((f, idx) => (
                      <li
                        key={`${f.code}-${idx}`}
                        className="rounded-xl border border-line bg-card p-3.5 text-xs"
                      >
                        <p className="font-medium text-ink">{f.title}</p>
                        <p className="mt-1 leading-relaxed text-ink-2">{f.detail}</p>
                        {f.source_url && (
                          <a
                            href={f.source_url}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-1 inline-block py-1.5 text-[11px] font-medium text-brand underline underline-offset-2 hover:text-brand-hover"
                          >
                            Read official NAFDAC source
                          </a>
                        )}
                      </li>
                    ))}
                  </ul>

                  {/* 6. Warm, Direct Action Handoffs */}
                  <div className="mt-4 space-y-3 border-t border-line pt-4">
                    {result.verification.next_actions.mas_sms_route && (
                      <div className="rounded-xl border border-line bg-card p-3.5">
                        <p className="text-xs font-semibold text-ink">
                          Confirm this physical pack with MAS SMS (
                          {result.verification.next_actions.mas_sms_route.vendor})
                        </p>
                        <p className="mt-1 text-xs text-ink-2">
                          {result.verification.next_actions.mas_sms_route.instruction}
                        </p>
                        {result.verification.next_actions.mas_sms_route.sms_uri ? (
                          <a
                            href={result.verification.next_actions.mas_sms_route.sms_uri}
                            className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-brand-hover"
                          >
                            <MessageSquare className="h-3.5 w-3.5" strokeWidth={1.5} />
                            Open SMS to {result.verification.next_actions.mas_sms_route.shortcode}
                          </a>
                        ) : (
                          <div className="mt-3 flex flex-wrap gap-2">
                            {result.verification.next_actions.mas_sms_route.all_providers.map(
                              (p) => (
                                <a
                                  key={p.shortcode}
                                  href={`sms:${p.shortcode}`}
                                  className="font-mono-tabular rounded-lg border border-line-strong bg-canvas px-2.5 py-1.5 text-xs text-ink transition-colors hover:border-brand"
                                >
                                  {p.vendor} {p.shortcode}
                                </a>
                              )
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {result.verification.next_actions.nafdac_report_packet && (
                      <div className="rounded-xl border border-stop-line bg-card p-3.5">
                        <p className="text-xs font-semibold text-stop">
                          Send this pack report to NAFDAC
                        </p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => void copyReport(reportText)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-stop px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-stop/90"
                          >
                            <FileText className="h-3.5 w-3.5" strokeWidth={1.5} />
                            <span aria-live="polite">
                              {copiedReport ? "Report copied" : "Copy pre-filled report"}
                            </span>
                          </button>
                          <a
                            href={`mailto:${result.verification.next_actions.nafdac_report_packet.email_to}?subject=${encodeURIComponent(
                              result.verification.next_actions.nafdac_report_packet.subject
                            )}&body=${encodeURIComponent(
                              result.verification.next_actions.nafdac_report_packet.body
                            )}`}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-canvas px-3 py-2 text-xs font-medium text-ink transition-colors hover:border-ink"
                          >
                            <Mail className="h-3.5 w-3.5" strokeWidth={1.5} />
                            Email sf.alert
                          </a>
                          <a
                            href={`tel:${result.verification.next_actions.nafdac_report_packet.phone_complaints}`}
                            className="font-mono-tabular inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-canvas px-3 py-2 text-xs font-medium text-ink transition-colors hover:border-ink"
                          >
                            <Phone className="h-3.5 w-3.5" strokeWidth={1.5} />
                            {result.verification.next_actions.nafdac_report_packet.phone_complaints}
                          </a>
                          <a
                            href={result.verification.next_actions.nafdac_report_packet.med_safety_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-canvas px-3 py-2 text-xs font-medium text-ink transition-colors hover:border-ink"
                          >
                            Med Safety portal
                          </a>
                        </div>
                        {copyFailed && (
                          <div className="mt-3">
                            <label
                              htmlFor="nafdac-report-text"
                              className="block text-[11px] text-ink-2"
                            >
                              Your phone blocked copying. The report is selected below: press and hold
                              it, then choose Copy.
                            </label>
                            <textarea
                              id="nafdac-report-text"
                              readOnly
                              value={reportText}
                              rows={6}
                              autoFocus
                              onFocus={(e) => e.currentTarget.select()}
                              className="font-mono-tabular mt-1.5 w-full rounded-lg border border-line-strong bg-canvas p-2.5 text-[11px] leading-relaxed text-ink"
                            />
                          </div>
                        )}
                      </div>
                    )}

                    <p className="text-[11px] leading-relaxed text-ink-3">
                      <span className="font-medium text-ink-2">
                        Already took a dose and feel unwell?
                      </span>{" "}
                      {result.verification.next_actions.adr_sms_route.instruction}
                    </p>

                    <button
                      type="button"
                      onClick={() => scrollToSection(scannerRef.current)}
                      className="flex w-full items-center justify-center gap-2 rounded-lg border border-line-strong bg-card px-4 py-2.5 text-xs font-medium text-ink transition-colors hover:border-brand"
                    >
                      <Camera className="h-3.5 w-3.5" strokeWidth={1.5} />
                      Check another pack
                    </button>
                  </div>
                </div>
              </section>
            )}

            {/* Why the last check didn't produce a verdict, and what to do next */}
            {uiError && (
              <ErrorNotice
                ref={errorRef}
                error={uiError}
                secondsLeft={uiError.kind === "rate_limited" ? rateLimitSecondsLeft : 0}
                onRetry={retryLast}
                onManual={openManualEntry}
                onRetake={retakePhoto}
                onDismiss={() => setUiError(null)}
              />
            )}

            {/* Location + 2-Photo Inspection Desk */}
            <section ref={scannerRef} className="scroll-mt-4 rounded-2xl border border-line bg-card p-5">
              <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-ink-2">
                    <MapPin className="h-3.5 w-3.5 text-ink-3" strokeWidth={1.5} />
                    Kwara LGA
                  </label>
                  <select
                    value={lga}
                    onChange={(e) => setLga(e.target.value)}
                    className="w-full rounded-lg border border-line-strong bg-canvas px-3 py-2 text-sm text-ink outline-none transition-colors focus:border-brand focus:bg-card"
                  >
                    {catalog.kwara_lgas.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-ink-2">
                    Ward or pharmacy area
                  </label>
                  <input
                    type="text"
                    placeholder="Tanke, Fate Road, Challenge"
                    value={ward}
                    onChange={(e) => setWard(e.target.value)}
                    className="w-full rounded-lg border border-line-strong bg-canvas px-3 py-2 text-sm text-ink placeholder:text-ink-3 outline-none transition-colors focus:border-brand focus:bg-card"
                  />
                </div>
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

              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-ink">Snap front and back of pack</h2>
                <span className="font-mono-tabular text-xs text-ink-3">
                  {photoCount}/2 loaded
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  {frontPhoto ? (
                    <div className="relative overflow-hidden rounded-xl border border-line-strong bg-canvas">
                      <img
                        src={frontPhoto.previewUrl}
                        alt="Front label of medicine pack"
                        className="h-32 w-full object-cover"
                      />
                      <span className="font-mono-tabular absolute bottom-2 left-2 rounded bg-ink/80 px-2 py-0.5 text-[11px] font-medium text-white">
                        1 · Front
                      </span>
                      <button
                        type="button"
                        onClick={() => setFrontPhoto(null)}
                        className="absolute right-1.5 top-1.5 rounded-lg bg-ink/80 p-2 text-white transition-colors hover:bg-ink"
                        aria-label="Remove front photo"
                      >
                        <X className="h-3.5 w-3.5" strokeWidth={1.5} />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={loading || !isOnline}
                      onClick={() => frontInputRef.current?.click()}
                      className="flex h-32 w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-line-strong bg-canvas p-3 text-center transition-colors hover:border-brand hover:bg-card disabled:opacity-50"
                    >
                      <Camera className="h-4 w-4 text-ink-2" strokeWidth={1.5} />
                      <span className="text-xs font-medium text-ink">Front panel</span>
                      <span className="text-[11px] text-ink-3">Brand and strength</span>
                    </button>
                  )}
                </div>

                <div>
                  {backPhoto ? (
                    <div className="relative overflow-hidden rounded-xl border border-line-strong bg-canvas">
                      <img
                        src={backPhoto.previewUrl}
                        alt="Back or side label of medicine pack"
                        className="h-32 w-full object-cover"
                      />
                      <span className="font-mono-tabular absolute bottom-2 left-2 rounded bg-ink/80 px-2 py-0.5 text-[11px] font-medium text-white">
                        2 · Back / side
                      </span>
                      <button
                        type="button"
                        onClick={() => setBackPhoto(null)}
                        className="absolute right-1.5 top-1.5 rounded-lg bg-ink/80 p-2 text-white transition-colors hover:bg-ink"
                        aria-label="Remove back photo"
                      >
                        <X className="h-3.5 w-3.5" strokeWidth={1.5} />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={loading || !isOnline}
                      onClick={() => backInputRef.current?.click()}
                      className="flex h-32 w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-line-strong bg-canvas p-3 text-center transition-colors hover:border-brand hover:bg-card disabled:opacity-50"
                    >
                      <ImagePlus className="h-4 w-4 text-ink-2" strokeWidth={1.5} />
                      <span className="text-xs font-medium text-ink">Back or side panel</span>
                      <span className="text-[11px] text-ink-3">NRN, batch, expiry, MAS</span>
                    </button>
                  )}
                </div>
              </div>

              <button
                type="button"
                disabled={loading || photoCount === 0 || !isOnline || rateLimitSecondsLeft > 0}
                onClick={handleScanPhotos}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-brand px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-45"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
                    Reading label and verifying 5 NAFDAC rules
                  </>
                ) : rateLimitSecondsLeft > 0 ? (
                  <>
                    <Clock className="h-4 w-4" strokeWidth={1.5} />
                    Photo checks open again in {rateLimitSecondsLeft}s
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-4 w-4" strokeWidth={1.5} />
                    {photoCount === 2
                      ? "Check both photos"
                      : photoCount === 1
                        ? "Check photo"
                        : "Select a pack photo to check"}
                  </>
                )}
              </button>

              {loading && (
                <button
                  type="button"
                  onClick={cancelCheck}
                  className="mx-auto mt-2 block rounded-md px-2 py-1 text-xs font-medium text-ink-2 underline-offset-2 hover:text-ink hover:underline"
                >
                  Cancel check
                </button>
              )}

              {/* Official 2026 NAFDAC & Emzor Evidence Photo Loader */}
              <div className="mt-6 border-t border-line pt-4">
                <div className="mb-2.5 flex items-baseline justify-between gap-2">
                  <h3 className="text-xs font-medium text-ink">
                    Try real 2026 NAFDAC and Emzor pack photos
                  </h3>
                  <span className="text-[11px] text-ink-3">Runs live Vision OCR</span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {catalog.sample_photos.map((sample) => (
                    <button
                      key={sample.id}
                      type="button"
                      disabled={loading || loadingSampleId !== null}
                      onClick={() => handleLoadOfficialPhoto(sample)}
                      className="flex items-center gap-2.5 rounded-xl border border-line bg-canvas p-2 text-left transition-colors hover:border-brand hover:bg-card disabled:opacity-50"
                    >
                      <img
                        src={sample.front_url}
                        alt={sample.label}
                        className="h-11 w-11 shrink-0 rounded-lg border border-line object-cover"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-ink">
                          {loadingSampleId === sample.id ? "Loading photo..." : sample.label}
                        </p>
                        <p className="truncate text-[11px] text-ink-2">{sample.subtitle}</p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Instant Deterministic Scenarios */}
              <div className="mt-5 border-t border-line pt-4">
                <div className="mb-2.5 flex items-baseline justify-between gap-2">
                  <h3 className="text-xs font-medium text-ink">
                    Instant rule-engine test cases
                  </h3>
                  <span className="text-[11px] text-ink-3">Works offline</span>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {catalog.fixtures.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      disabled={loading}
                      onClick={() => handleFixture(f.id)}
                      className="rounded-lg border border-line bg-card px-3 py-2 text-left transition-colors hover:border-brand hover:bg-canvas disabled:opacity-50"
                    >
                      <p className="truncate text-xs font-medium text-ink">{f.label}</p>
                      <p className="truncate text-[11px] text-ink-3">{f.subtitle}</p>
                    </button>
                  ))}
                </div>
              </div>

              {/* Manual Cut-Strip / Offline Drawer */}
              <div ref={manualRef} className="mt-5 scroll-mt-4 border-t border-line pt-4">
                <button
                  type="button"
                  onClick={() => setShowManual((v) => !v)}
                  className="-my-2 flex min-h-11 w-full items-center justify-between gap-3 py-2 text-left text-xs font-medium text-ink hover:text-brand"
                >
                  <span>Cut blister strip or offline? Enter pack details manually</span>
                  {showManual ? (
                    <ChevronUp className="h-4 w-4 text-ink-3" strokeWidth={1.5} />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-ink-3" strokeWidth={1.5} />
                  )}
                </button>

                {showManual && (
                  <form onSubmit={handleManualSubmit} className="mt-3 space-y-3">
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <input
                        value={manualName}
                        onChange={(e) => setManualName(e.target.value)}
                        placeholder="Product name"
                        className="rounded-lg border border-line-strong bg-canvas px-3 py-2 text-xs text-ink placeholder:text-ink-3 outline-none focus:border-brand focus:bg-card"
                      />
                      <input
                        value={manualIngredient}
                        onChange={(e) => setManualIngredient(e.target.value)}
                        placeholder="Active ingredient"
                        className="rounded-lg border border-line-strong bg-canvas px-3 py-2 text-xs text-ink placeholder:text-ink-3 outline-none focus:border-brand focus:bg-card"
                      />
                      <input
                        value={manualRegNo}
                        onChange={(e) => setManualRegNo(e.target.value)}
                        placeholder="NAFDAC reg no (e.g. 04-0411)"
                        className="font-mono-tabular rounded-lg border border-line-strong bg-canvas px-3 py-2 text-xs text-ink placeholder:text-ink-3 outline-none focus:border-brand focus:bg-card"
                      />
                      <input
                        value={manualBatchNo}
                        onChange={(e) => setManualBatchNo(e.target.value)}
                        placeholder="Batch no (e.g. BN600)"
                        className="font-mono-tabular rounded-lg border border-line-strong bg-canvas px-3 py-2 text-xs text-ink placeholder:text-ink-3 outline-none focus:border-brand focus:bg-card"
                      />
                      <input
                        value={manualMaker}
                        onChange={(e) => setManualMaker(e.target.value)}
                        placeholder="Manufacturer or marketer"
                        className="rounded-lg border border-line-strong bg-canvas px-3 py-2 text-xs text-ink placeholder:text-ink-3 outline-none focus:border-brand focus:bg-card"
                      />
                      <input
                        value={manualExp}
                        onChange={(e) => setManualExp(e.target.value)}
                        placeholder="Expiry (AUG 2027, 08/27, 2027-08)"
                        className="font-mono-tabular rounded-lg border border-line-strong bg-canvas px-3 py-2 text-xs text-ink placeholder:text-ink-3 outline-none focus:border-brand focus:bg-card"
                      />
                      <select
                        value={manualHasAddress}
                        onChange={(e) =>
                          setManualHasAddress(e.target.value as "unknown" | "yes" | "no")
                        }
                        className="rounded-lg border border-line-strong bg-canvas px-3 py-2 text-xs text-ink"
                      >
                        <option value="unknown">Factory address status</option>
                        <option value="yes">Physical street address printed</option>
                        <option value="no">Missing physical street address</option>
                      </select>
                      <select
                        value={manualHasMas}
                        onChange={(e) =>
                          setManualHasMas(e.target.value as "unknown" | "yes" | "no")
                        }
                        className="rounded-lg border border-line-strong bg-canvas px-3 py-2 text-xs text-ink"
                      >
                        <option value="unknown">MAS scratch panel status</option>
                        <option value="yes">Silver scratch panel present</option>
                        <option value="no">No scratch panel</option>
                      </select>
                    </div>
                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full rounded-lg border border-brand bg-brand px-4 py-2.5 text-xs font-medium text-white transition-colors hover:bg-brand-hover disabled:opacity-50"
                    >
                      Check against NAFDAC rules
                    </button>
                  </form>
                )}
              </div>
            </section>
          </div>

          {/* RIGHT COLUMN (5 cols): Live Kwara 48h Outbreak Radar & Pharmacy Intake Ledger */}
          <aside className="min-w-0 space-y-6 lg:col-span-5">
            <section
              ref={radarRef}
              id="radar"
              aria-labelledby="radar-heading"
              className="scroll-mt-4 rounded-2xl border border-line bg-card p-5"
            >
              <div className="mb-4 flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <Radio className="h-4 w-4 text-brand" strokeWidth={1.5} />
                    <h2 id="radar-heading" className="text-sm font-semibold text-ink">
                      Kwara 48h LGA outbreak radar
                    </h2>
                  </div>
                  <p className="mt-1 text-xs text-ink-2">
                    Shared cross-device sightings · 3 unique phones trigger an LGA alert
                  </p>
                  {radarFeed && radarUpdatedAt && (
                    <p className="font-mono-tabular mt-1 text-[11px] text-ink-3">
                      Updated {formatClock(radarUpdatedAt)}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  disabled={radarLoading}
                  onClick={() => void refreshRadarFeed()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-canvas px-2.5 py-1.5 text-xs font-medium text-ink transition-colors hover:border-brand disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${radarLoading ? "animate-spin" : ""}`}
                    strokeWidth={1.5}
                  />
                  Refresh
                </button>
              </div>

              {(radarError || !isOnline) && radarFeed && (
                <p
                  role="status"
                  className="mb-3 flex items-start gap-2 rounded-xl border border-line-strong bg-canvas px-3 py-2 text-[11px] leading-relaxed text-ink-2"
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
                  <div role="status" className="rounded-xl border border-line-strong bg-canvas p-4 text-xs text-ink-2">
                    <p className="font-semibold text-ink">The radar couldn&apos;t load</p>
                    <p className="mt-1 leading-relaxed">
                      Sightings from other phones aren&apos;t shown. That doesn&apos;t mean there are none
                      in your LGA. Your own checks still work.
                    </p>
                    <button
                      type="button"
                      onClick={() => void refreshRadarFeed()}
                      disabled={radarLoading || !isOnline}
                      className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-card px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-brand disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${radarLoading ? "animate-spin" : ""}`} strokeWidth={1.5} />
                      Try again
                    </button>
                  </div>
                ) : (
                  <div className="rounded-xl border border-line bg-canvas p-4 text-center text-xs text-ink-3" aria-busy="true">
                    Loading the latest sightings…
                  </div>
                )
              ) : (
              <>
              <div className={`mb-4 grid grid-cols-2 gap-2.5 ${radarError || !isOnline ? "opacity-70" : ""}`}>
                <div className="rounded-xl border border-line bg-canvas p-3">
                  <p className="text-[11px] text-ink-3">Active LGA clusters</p>
                  <p className="font-mono-tabular mt-1 text-xl font-semibold text-ink">
                    {radarFeed.active_clusters}
                  </p>
                </div>
                <div className="rounded-xl border border-line bg-canvas p-3">
                  <p className="text-[11px] text-ink-3">Tracked batches (48h)</p>
                  <p className="font-mono-tabular mt-1 text-xl font-semibold text-ink">
                    {radarFeed.total_tracked_batches}
                  </p>
                </div>
              </div>

              {radarFeed.items.length === 0 ? (
                <div className="rounded-xl border border-dashed border-line-strong bg-canvas p-4 text-center text-xs text-ink-3">
                  No flagged batches recorded in the last 48 hours. Run Radar Batch Test across 3
                  phones to watch a live Kwara LGA cluster form.
                </div>
              ) : (
                <ul className="space-y-2.5">
                  {radarFeed.items.slice(0, 8).map((item) => {
                    const pct = Math.min(
                      100,
                      Math.round((item.unique_sightings_48h / item.threshold) * 100)
                    );
                    return (
                      <li
                        key={item.key}
                        className={`rounded-xl border p-3 ${
                          item.cluster_active
                            ? "border-stop-line bg-stop-tint"
                            : "border-line bg-canvas"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-xs font-medium text-ink">
                              {item.lga} · Batch{" "}
                              <span className="font-mono-tabular">{item.batch}</span>
                            </p>
                            <p className="mt-0.5 truncate text-[11px] text-ink-2">
                              {item.product}
                              {item.wards.length > 0 ? ` · ${item.wards.join(", ")}` : ""}
                            </p>
                          </div>
                          <span
                            className={`font-mono-tabular shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium ${
                              item.cluster_active
                                ? "bg-stop text-white"
                                : "border border-line bg-card text-ink"
                            }`}
                          >
                            {item.unique_sightings_48h}/{item.threshold}
                          </span>
                        </div>
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-line">
                          <div
                            className={`h-full rounded-full ${
                              item.cluster_active ? "bg-stop" : "bg-brand"
                            }`}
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
            </section>

            {/* Pharmacy & Personal Intake Ledger */}
            <section className="rounded-2xl border border-line bg-card p-5">
              <div className="mb-4 flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-ink">Pharmacy intake ledger</h2>
                  <p className="mt-1 text-xs text-ink-2">
                    <span className="font-mono-tabular">{logs.length}</span> checks saved on this
                    device
                  </p>
                </div>
                {logs.length > 0 && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleExportCsv}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-canvas px-2.5 py-1.5 text-xs font-medium text-ink transition-colors hover:border-brand"
                    >
                      <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
                      CSV
                    </button>
                    <button
                      type="button"
                      onClick={handleClearLogs}
                      className="inline-flex items-center rounded-lg border border-line-strong bg-canvas p-1.5 text-ink-3 transition-colors hover:border-stop hover:text-stop"
                      aria-label="Clear scan log"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                    </button>
                  </div>
                )}
              </div>

              {logs.length === 0 ? (
                <div className="rounded-xl border border-dashed border-line-strong bg-canvas p-4 text-center text-xs text-ink-3">
                  No scans logged yet. Checked packs appear here for CSV carton audit export.
                </div>
              ) : (
                <ul className="max-h-80 divide-y divide-line overflow-y-auto">
                  {logs.map((item) => (
                    <li key={item.scan_id} className="py-2.5 text-xs">
                      <div className="flex items-start justify-between gap-3">
                        <p className="min-w-0 truncate font-medium text-ink">{item.product_name}</p>
                        <span
                          className={`shrink-0 whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-medium ${logBadge(item.verdict).cls}`}
                        >
                          {logBadge(item.verdict).label}
                        </span>
                      </div>
                      <p className="font-mono-tabular mt-0.5 break-words text-[11px] text-ink-3">
                        {item.nafdac_reg_no || "No NRN"} · {item.batch_no || "No batch"} ·{" "}
                        {item.lga}
                      </p>
                      {item.top_flag && (
                        <p className="mt-0.5 break-words text-[11px] text-ink-2">{item.top_flag}</p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <footer className="rounded-xl border border-line bg-canvas p-4 text-[11px] leading-relaxed text-ink-2">
              <p className="font-medium text-ink">Verified offline regulatory subset</p>
              <p className="font-mono-tabular mt-1">
                {catalog.counts.nafdac_alerts} alerts · {catalog.counts.blacklisted_manufacturers}{" "}
                blacklisted firms · {catalog.counts.greenbook_records} real Greenbook NRNs ·{" "}
                {catalog.counts.mas_vendors} MAS shortcodes
              </p>
              <p className="mt-1.5 text-ink-3">
                Komb checks packaging disclosures and NAFDAC notices. It never certifies chemical
                authenticity from a photo.
              </p>
            </footer>
          </aside>
        </div>
      </main>
    </div>
  );
}
