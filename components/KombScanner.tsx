"use client";

import Link from "next/link";
import React, { useCallback, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowUp,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  FileText,
  ImagePlus,
  Info,
  Keyboard,
  Loader2,
  Mail,
  MapPin,
  MessageSquare,
  Pencil,
  Phone,
  Plus,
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
import { KombLens } from "@/components/KombLens";
import { ThemeToggle } from "@/components/ThemeToggle";
import { VERDICT_GUIDE, layerStatusStyle, verdictPalette } from "@/lib/verdict-ui";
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
import { AgentActivity } from "@/components/AgentActivity";
import { buildScanResponse } from "@/lib/scan-record";
import type {
  ClientLogRecord,
  ImagePayloadItem,
  LayerStatus,
  ScanResponse,
  VerdictLevel,
  VerificationFinding,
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

function formatLogTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

// A label read can carry any text. Text starting with = + - @ tab or carriage return would run as a
// formula in Excel or Sheets, so it gets a leading quote. Real numbers are left alone.
function csvEscape(val: string | number | boolean | null | undefined): string {
  let s = val == null ? "" : String(val);
  if (typeof val === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/** One message from the person: what they sent Komb to check. */
interface Ask {
  id: number;
  kind: "photos" | "typed" | "fixture" | "correction";
  text: string;
  photos?: CapturedPhoto[];
}

interface ThreadEntry {
  ask: Ask;
  result: ScanResponse;
}

let askSeq = 0;
function nextAskId() {
  askSeq += 1;
  return askSeq;
}

/** Keeps the newest message in view as the conversation grows (runs once per new message). */
function scrollIntoViewEnd(el: HTMLElement | null) {
  el?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "end" });
}

/** The answer is in the page at once (for screen readers and tests); only its appearance is paced. */
function stagger(ms: number): React.CSSProperties {
  return { animationDelay: `${ms}ms` };
}

const STEP_MS = 150;
const PENDING_STEPS = [
  "Safety alerts",
  "Blacklisted companies",
  "Registry 3-way check",
  "Expiry & label compliance",
  "48h Kwara LGA radar",
];

function AssistantAvatar({ thinking = false }: { thinking?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className="relative mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-brand-deep text-white"
    >
      <KombMark className="h-4 w-auto" />
      {thinking && (
        <span className="absolute inset-0 motion-safe:animate-scan">
          <span className="absolute inset-x-1.5 top-1/2 h-0.5 rounded-full bg-white/90" />
        </span>
      )}
    </span>
  );
}

function UserBubble({ ask }: { ask: Ask }) {
  return (
    <div className="flex justify-end">
      <div className="flex max-w-[85%] flex-col items-end gap-2 sm:max-w-[75%]">
        {ask.photos && ask.photos.length > 0 && (
          <div className="flex gap-2">
            {ask.photos.map((p) => (
              <img
                key={p.slot}
                src={p.previewUrl}
                alt={p.slot === "front" ? "Front of the pack you sent" : "Back of the pack you sent"}
                className="h-28 w-28 rounded-2xl border border-line object-cover sm:h-32 sm:w-32"
              />
            ))}
          </div>
        )}
        <p className="rounded-2xl rounded-br-md bg-brand-fill px-4 py-2.5 text-sm leading-relaxed text-on-fill shadow-float">
          {ask.text}
        </p>
      </div>
    </div>
  );
}

function ThinkingBubble({
  photo,
  seconds,
  onCancel,
}: {
  photo: boolean;
  seconds: number;
  onCancel: () => void;
}) {
  return (
    <div ref={scrollIntoViewEnd} className="flex gap-3" role="status" aria-live="polite">
      <AssistantAvatar thinking />
      <div className="min-w-0 flex-1 rounded-2xl rounded-tl-md border border-line bg-card px-4 py-3.5 shadow-float motion-safe:animate-rise">
        <p className="flex items-center gap-2 text-sm font-medium text-ink">
          {photo ? "Reading the label" : "Running the checks"}
          <span className="inline-flex gap-1" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className="h-1.5 w-1.5 rounded-full bg-brand motion-safe:animate-dot"
                style={stagger(i * 160)}
              />
            ))}
          </span>
          {photo && seconds > 0 && (
            <span className="font-mono-tabular text-xs font-normal text-ink-3">{seconds}s</span>
          )}
        </p>
        {photo && (
          <p className="mt-1 text-xs leading-relaxed text-ink-2">
            The AI is reading the printed name, registration number, batch, expiry and maker. Small print
            can take a few seconds.
          </p>
        )}
        <ol className="mt-3 space-y-1.5">
          {PENDING_STEPS.map((s) => (
            <li key={s} className="flex items-center gap-2 text-xs text-ink-3">
              <span className="h-1.5 w-1.5 rounded-full bg-line-strong" />
              {s}
            </li>
          ))}
        </ol>
        <button
          type="button"
          onClick={onCancel}
          className="mt-3 rounded-md text-xs font-medium text-ink-2 underline underline-offset-2 hover:text-ink"
        >
          Cancel check
        </button>
      </div>
    </div>
  );
}

function PastAnswer({ result }: { result: ScanResponse }) {
  const p = verdictPalette(result.verification.verdict);
  return (
    <div className="flex gap-3">
      <AssistantAvatar />
      <div className={`min-w-0 flex-1 rounded-2xl rounded-tl-md border px-4 py-3 ${p.card}`}>
        <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${p.heading}`}>
          <p.Icon className="h-3.5 w-3.5" strokeWidth={1.5} />
          {p.label}
        </span>
        <p className="mt-1 text-sm leading-relaxed text-ink">{result.verification.headline}</p>
        <p className="font-mono-tabular mt-1 text-[11px] text-ink-3">{result.scan_id}</p>
      </div>
    </div>
  );
}

// Says what a source link opens: the real alert a sample copies, or NAFDAC's own page.
function sourceLinkText(f: VerificationFinding): string {
  if (f.layer === "GREENBOOK_3WAY") return "NAFDAC Greenbook";
  if (f.source_kind === "sample") {
    return f.layer === "ALERT_DB" ? "Real NAFDAC alert this sample copies" : "Real NAFDAC notice this sample copies";
  }
  return f.layer === "ALERT_DB" ? "NAFDAC alert notice" : "NAFDAC notice";
}

export function KombScanner({ catalog }: { catalog: CatalogProps }) {
  const frontInputRef = useRef<HTMLInputElement | null>(null);
  const backInputRef = useRef<HTMLInputElement | null>(null);
  const frontButtonRef = useRef<HTMLButtonElement | null>(null);
  const manualRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const timedOutRef = useRef<boolean>(false);
  const retryRef = useRef<(() => void) | null>(null);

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

  // The conversation: earlier exchanges, then the latest message and its answer, error or wait.
  const [thread, setThread] = useState<ThreadEntry[]>([]);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [result, setResult] = useState<ScanResponse | null>(null);
  const [uiError, setUiError] = useState<ScanUiError | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [loadingSince, setLoadingSince] = useState<number | null>(null);
  const [loadingSampleId, setLoadingSampleId] = useState<string | null>(null);
  const [rateLimitUntil, setRateLimitUntil] = useState<number | null>(null);
  const [showManual, setShowManual] = useState<boolean>(false);
  const [panelOpen, setPanelOpen] = useState<boolean>(false);
  const [showGuide, setShowGuide] = useState<boolean>(false);
  const [showChecks, setShowChecks] = useState<boolean>(false);
  const [copiedReport, setCopiedReport] = useState<boolean>(false);
  const [copyFailed, setCopyFailed] = useState<boolean>(false);

  const [frontPhoto, setFrontPhoto] = useState<CapturedPhoto | null>(null);
  const [backPhoto, setBackPhoto] = useState<CapturedPhoto | null>(null);
  const [photoSource, setPhotoSource] = useState<string | null>(null);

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

  // Ticks once a second while a check runs (elapsed time) or a rate-limit wait is set.
  const clockNow = useClock(loading || rateLimitUntil !== null);

  function syncInlineEditor(scanRes: ScanResponse) {
    setEditingRead(false);
    setEditProduct(scanRes.extracted.product_name || "");
    setEditNrn(scanRes.extracted.nafdac_reg_no || "");
    setEditBatch(scanRes.extracted.batch_no || "");
    setEditExp(scanRes.extracted.exp_date || "");
    setEditMaker(scanRes.extracted.stated_manufacturer || "");
  }

  function runOfflineLocal(extracted: ScanResponse["extracted"], samplePack = false): ScanResponse {
    const start = performance.now();
    const verification = verifyDrugPack(extracted, {
      sample_pack: samplePack,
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

  function startNewCheck() {
    abortRef.current?.abort();
    setAsk(null);
    setResult(null);
    setThread([]);
    setUiError(null);
    setEditingRead(false);
    setShowManual(false);
    setFrontPhoto(null);
    setBackPhoto(null);
    setPhotoSource(null);
    setPanelOpen(false);
  }

  async function callScanApi(
    mode: ScanMode,
    payload: Record<string, unknown>,
    askInfo: Ask,
    offlineFallback?: () => ScanResponse
  ) {
    // Keep the main workspace focused on the active pack; past checks live in the left history rail.
    // Safety: never leave an earlier verdict as the answer to this pack, even if this check fails.
    setAsk(askInfo);
    setResult(null);
    setEditingRead(false);
    setShowChecks(false);
    setUiError(null);
    setCopiedReport(false);
    setCopyFailed(false);
    syncClock();
    setLoadingSince(Date.now());
    setLoading(true);
    if (rateLimitUntil !== null && Date.now() >= rateLimitUntil) setRateLimitUntil(null);
    retryRef.current = () => void callScanApi(mode, payload, askInfo, offlineFallback);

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
      setUiError(describeScanFailure({ mode, timedOut: aborted, networkFailure: !aborted }));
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
    setPanelOpen(false);
    setShowManual(true);
    requestAnimationFrame(() => {
      manualRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      manualRef.current?.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
    });
  }

  function retakePhoto() {
    setUiError(null);
    setFrontPhoto(null);
    setBackPhoto(null);
    setPhotoSource(null);
    frontInputRef.current?.click();
  }

  function retryLast() {
    const retry = retryRef.current;
    setUiError(null);
    retry?.();
  }

  function focusComposer() {
    setPanelOpen(false);
    frontButtonRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    frontButtonRef.current?.focus({ preventScroll: true });
  }

  // "Need back or side photo": put the front photo back and open the camera for the other side.
  function addBackPhoto() {
    const sentFront = ask?.photos?.find((p) => p.slot === "front");
    if (sentFront && !frontPhoto) setFrontPhoto(sentFront);
    backInputRef.current?.click();
  }

  async function handlePhotoPick(slot: "front" | "back", e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    setUiError(null);
    setPhotoSource(null);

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
    setShowManual(false);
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
      setPhotoSource(sample.label);
    } catch {
      setUiError(samplePhotoError());
    } finally {
      setLoadingSampleId(null);
    }
  }

  async function handleScanPhotos() {
    const selected = [frontPhoto, backPhoto].filter((p): p is CapturedPhoto => Boolean(p));
    if (selected.length === 0) return; // the button is disabled until a photo is added
    const sides = selected.length === 2 ? "front and back" : selected[0].slot === "front" ? "front" : "back";
    const askInfo: Ask = {
      id: nextAskId(),
      kind: "photos",
      text: photoSource ? `Check this pack: ${photoSource}` : `Check this pack (${sides})`,
      photos: selected,
    };
    // Sent photos leave the composer, like any message; they stay in the conversation.
    setFrontPhoto(null);
    setBackPhoto(null);
    setPhotoSource(null);
    await callScanApi(
      "image",
      { mode: "image", images: selected.map((p) => ({ base64: p.base64, mime_type: p.mime_type })) },
      askInfo
    );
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
    const summary = [correctedPack.product_name, correctedPack.nafdac_reg_no, correctedPack.batch_no && `batch ${correctedPack.batch_no}`]
      .filter(Boolean)
      .join(", ");

    await callScanApi(
      "manual",
      { mode: "manual", manual_pack: correctedPack },
      { id: nextAskId(), kind: "correction", text: `I corrected the read: ${summary || "check again"}` },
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
    const label = catalog.fixtures.find((f) => f.id === fixtureId)?.label ?? fixtureId;
    setShowManual(false);
    await callScanApi(
      "fixture",
      { mode: "fixture", fixture_id: fixtureId },
      { id: nextAskId(), kind: "fixture", text: `Run the test case: ${label}` },
      fixture ? () => runOfflineLocal(fixture.pack, true) : undefined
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
      has_physical_factory_address: manualHasAddress === "unknown" ? null : manualHasAddress === "yes",
      has_mas_scratch_panel: manualHasMas === "unknown" ? null : manualHasMas === "yes",
      mas_vendor_hint: null,
      is_small_blister_or_vial: null,
    };
    const summary = [manualPack.product_name, manualPack.nafdac_reg_no, manualPack.batch_no && `batch ${manualPack.batch_no}`]
      .filter(Boolean)
      .join(", ");

    await callScanApi(
      "manual",
      { mode: "manual", manual_pack: manualPack },
      { id: nextAskId(), kind: "typed", text: summary ? `Check these details: ${summary}` : "Check these details" },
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

  const rateLimitSecondsLeft = rateLimitUntil ? Math.max(0, Math.ceil((rateLimitUntil - clockNow) / 1000)) : 0;
  const elapsedSeconds = loading && loadingSince ? Math.max(0, Math.floor((clockNow - loadingSince) / 1000)) : 0;
  const reportText = result?.verification.next_actions.nafdac_report_packet
    ? `${result.verification.next_actions.nafdac_report_packet.subject}\n\n${result.verification.next_actions.nafdac_report_packet.body}`
    : "";
  const vStyle = result ? verdictPalette(result.verification.verdict) : null;
  const VerdictIcon = vStyle?.Icon ?? ShieldCheck;
  const photoCount = (frontPhoto ? 1 : 0) + (backPhoto ? 1 : 0);
  const gbComp = result?.verification.greenbook_comparison;
  const hasConversation = thread.length > 0 || ask !== null;
  const radarStale = Boolean(radarFeed && (radarError || !isOnline));
  const radarAlert = Boolean(radarFeed && radarFeed.active_clusters > 0);
  const fieldClass =
    "w-full rounded-xl border border-line-strong bg-card px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-3 outline-none transition-colors focus:border-brand sm:text-[13px]";

  // Timeline of the answer: what was read, each check, then the verdict and the details.
  const layerCount = result?.verification.layers_checked.length ?? 0;
  const verdictAt = (layerCount + 1) * STEP_MS + 120;
  const headlineWords = result ? result.verification.headline.split(" ") : [];
  const detailsAt = verdictAt + 160 + headlineWords.length * 28 + 120;
  const readStep = !result
    ? ""
    : result.mode_used === "live_vision"
      ? result.vision_cache_hit
        ? "Read the label (same photo as before, from the cache)"
        : `Read the label in ${(result.timings_ms.vision_ms / 1000).toFixed(1)}s`
      : result.mode_used === "fixture"
        ? "Loaded the test case"
        : result.mode_used === "offline_local"
          ? "Took the details, checked on this phone"
          : "Took the details you typed";
  const readBits = result
    ? [
        result.extracted.product_name,
        result.extracted.nafdac_reg_no,
        result.extracted.batch_no ? `Batch ${result.extracted.batch_no}` : null,
        result.extracted.exp_date ? `Exp ${result.extracted.exp_date}` : null,
      ].filter((b): b is string => Boolean(b))
    : [];

  function renderSuggestions(variant: "cards" | "strip") {
    const strip = variant === "strip";
    return (
      <div className={strip ? "komb-strip-mask -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 pr-10 [scrollbar-width:none]" : "space-y-4"}>
        <div className={strip ? "contents" : ""}>
          {!strip && (
            <div className="mb-2 flex items-baseline justify-between gap-2">
              <h2 className="text-xs font-medium text-ink">Try sample pack photos</h2>
              <span className="text-[11px] text-ink-3">Fictional packs, read live by the AI</span>
            </div>
          )}
          <div className={strip ? "contents" : "grid gap-2 sm:grid-cols-2"}>
            {catalog.sample_photos.map((sample) => (
              <button
                key={sample.id}
                data-testid={`sample-${sample.id}`}
                type="button"
                disabled={loading || loadingSampleId !== null}
                onClick={() => handleLoadOfficialPhoto(sample)}
                className={
                  strip
                    ? "flex shrink-0 items-center gap-2 rounded-full border border-line bg-card py-1 pl-1 pr-3.5 text-left transition-colors hover:border-brand disabled:opacity-50"
                    : "flex items-center gap-3 rounded-2xl border border-line bg-card p-2.5 text-left shadow-float transition-colors hover:border-brand disabled:opacity-50"
                }
              >
                <img
                  src={sample.front_url}
                  alt={strip ? "" : sample.label}
                  className={
                    strip
                      ? "komb-pack-thumb h-7 w-7 shrink-0 rounded-full object-cover ring-1 ring-line"
                      : "komb-pack-thumb h-11 w-11 shrink-0 rounded-xl border border-line object-cover ring-1 ring-line"
                  }
                />
                <span className="min-w-0">
                  <span className={`block truncate font-medium text-ink ${strip ? "text-xs" : "text-[13px]"}`}>
                    {loadingSampleId === sample.id ? "Loading photo..." : sample.label}
                  </span>
                  {!strip && <span className="block truncate text-[11px] text-ink-2">{sample.subtitle}</span>}
                </span>
              </button>
            ))}
          </div>
        </div>
        {strip && <span aria-hidden="true" className="my-1.5 w-px shrink-0 bg-line" />}
        <div className={strip ? "contents" : ""}>
          {!strip && (
            <div className="mb-2 flex items-baseline justify-between gap-2">
              <h2 className="text-xs font-medium text-ink">Instant rule-engine test cases</h2>
              <span className="text-[11px] text-ink-3">No photo, works offline</span>
            </div>
          )}
          <div className={strip ? "contents" : "flex flex-wrap gap-1.5"}>
            {catalog.fixtures.map((f) => (
              <button
                key={f.id}
                data-testid={`fixture-${f.id}`}
                type="button"
                disabled={loading}
                onClick={() => handleFixture(f.id)}
                title={f.subtitle}
                className="shrink-0 rounded-full border border-line bg-card px-3.5 py-1.5 text-xs font-medium text-ink transition-colors hover:border-brand disabled:opacity-50"
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div ref={abortOnUnmount} className="flex h-dvh flex-col overflow-hidden bg-canvas text-ink">
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-line bg-rail/95 px-4 backdrop-blur-md sm:gap-3 lg:px-6">
        <Link href="/" className="flex min-w-0 items-center gap-2.5 rounded-xl" aria-label="Komb home">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-deep text-white">
            <KombMark className="h-4 w-auto" />
          </span>
          <span className="text-base font-semibold tracking-tight text-ink">Komb</span>
        </Link>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <ThemeToggle />
          <span
            data-testid="online-status"
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
              isOnline ? "border-line bg-card text-ink" : "border-caution-line bg-caution-tint text-caution"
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
          <button
            type="button"
            onClick={() => setPanelOpen((v) => !v)}
            aria-expanded={panelOpen}
            aria-controls="komb-panel"
            aria-label={panelOpen ? "Close radar and recent checks" : "Open radar and recent checks"}
            className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-card text-ink lg:hidden"
          >
            {panelOpen ? <X className="h-4 w-4" strokeWidth={1.5} /> : <Radio className="h-4 w-4" strokeWidth={1.5} />}
            {radarAlert && !panelOpen && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-stop" />}
          </button>
        </div>
      </header>

      <div className="relative flex min-h-0 flex-1">
        {/* Left sidebar rail (like ChatGPT / Claude): New check, Kwara LGA radar, recent history, collapsible guide */}
        <aside
          id="komb-panel"
          aria-label="Kwara LGA radar and recent checks"
          className={`flex min-h-0 flex-col overflow-y-auto border-line bg-rail lg:static lg:flex lg:w-[320px] lg:shrink-0 lg:border-r xl:w-[344px] ${
            panelOpen ? "absolute inset-0 z-20 flex" : "hidden"
          }`}
        >
          <div className="border-b border-line p-3.5">
            <button
              type="button"
              onClick={startNewCheck}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-line-strong bg-card px-3.5 py-2 text-xs font-medium text-ink shadow-float transition-colors hover:border-brand hover:text-brand"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
              New check
            </button>
          </div>

          <section id="radar" aria-labelledby="radar-heading" className="border-b border-line p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-tint text-brand">
                  <Radio className="h-3.5 w-3.5" strokeWidth={1.5} />
                </span>
                <div className="min-w-0">
                  <h2 id="radar-heading" className="text-[13px] font-semibold text-ink">
                    Kwara LGA radar
                  </h2>
                  <p className="text-[11px] text-ink-3">
                    48h sightings
                    {radarFeed && radarUpdatedAt ? ` · ${formatClock(radarUpdatedAt)}` : ""}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={radarLoading}
                onClick={() => void refreshRadarFeed()}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-line-strong bg-card px-2.5 py-1.5 text-[11px] font-medium text-ink transition-colors hover:border-brand disabled:opacity-50"
              >
                <RefreshCw className={`h-3 w-3 ${radarLoading ? "animate-spin" : ""}`} strokeWidth={1.5} />
                Refresh
              </button>
            </div>

            {radarStale && (
              <p
                role="status"
                className="mt-2.5 flex items-start gap-2 rounded-xl border border-line-strong bg-raised px-2.5 py-2 text-[11px] leading-snug text-ink-2"
              >
                <WifiOff className="mt-px h-3.5 w-3.5 shrink-0 text-ink-3" strokeWidth={1.5} />
                <span>
                  {isOnline ? "Couldn't refresh." : "Offline."} Showing counts from{" "}
                  {radarUpdatedAt ? formatClock(radarUpdatedAt) : "earlier"}.
                </span>
              </p>
            )}

            {!radarFeed ? (
              radarError ? (
                <div role="status" className="mt-3 rounded-xl border border-line-strong bg-raised p-3 text-xs text-ink-2">
                  <p className="font-medium text-ink">Radar unavailable</p>
                  <p className="mt-0.5 text-[11px] leading-snug">Your own checks still work.</p>
                  <button
                    type="button"
                    onClick={() => void refreshRadarFeed()}
                    disabled={radarLoading || !isOnline}
                    className="mt-2 inline-flex items-center gap-1 rounded-lg border border-line-strong bg-card px-2.5 py-1 text-[11px] font-medium text-ink hover:border-brand disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3 w-3 ${radarLoading ? "animate-spin" : ""}`} strokeWidth={1.5} />
                    Try again
                  </button>
                </div>
              ) : (
                <div className="mt-3 rounded-xl bg-raised p-3 text-center text-[11px] text-ink-3" aria-busy="true">
                  Loading sightings...
                </div>
              )
            ) : (
              <>
                <div className={`mt-3 grid grid-cols-2 gap-2 ${radarStale ? "opacity-70" : ""}`}>
                  <div className="rounded-xl border border-line bg-card px-3 py-2.5">
                    <p className="text-[10.5px] text-ink-3">Active alerts</p>
                    <p
                      data-testid="radar-active-clusters"
                      className={`font-mono-tabular mt-0.5 text-lg font-semibold ${radarAlert ? "text-stop" : "text-ink"}`}
                    >
                      {radarFeed.active_clusters}
                    </p>
                  </div>
                  <div className="rounded-xl border border-line bg-card px-3 py-2.5">
                    <p className="text-[10.5px] text-ink-3">Watched (48h)</p>
                    <p className="font-mono-tabular mt-0.5 text-lg font-semibold text-ink">{radarFeed.total_tracked_batches}</p>
                  </div>
                </div>

                {radarFeed.items.length === 0 ? (
                  <p className="mt-2.5 rounded-xl border border-dashed border-line-strong px-3 py-2.5 text-center text-[11px] leading-snug text-ink-3">
                    No flagged batches in 48h. 3 separate phones trigger an LGA alert.
                  </p>
                ) : (
                  <ul className="mt-2.5 space-y-1.5">
                    {radarFeed.items.slice(0, 6).map((item) => {
                      const pct = Math.min(100, Math.round((item.unique_sightings_48h / item.threshold) * 100));
                      return (
                        <li
                          key={item.key}
                          data-testid="radar-item"
                          data-batch={item.batch}
                          data-cluster={String(item.cluster_active)}
                          className={`rounded-xl border p-2.5 ${item.cluster_active ? "border-stop-line bg-stop-tint" : "border-line bg-card"}`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate text-[11.5px] font-medium text-ink">
                                {item.lga} · <span className="font-mono-tabular">{item.batch}</span>
                              </p>
                              <p className="mt-0.5 truncate text-[10.5px] text-ink-2">
                                {item.product}
                                {item.wards.length > 0 ? ` · ${item.wards.join(", ")}` : ""}
                              </p>
                            </div>
                            <span
                              className={`font-mono-tabular shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                                item.cluster_active ? "bg-stop-fill text-on-fill" : "border border-line bg-raised text-ink"
                              }`}
                            >
                              {item.cluster_active
                                ? `${item.unique_sightings_48h} · Alert`
                                : `${item.unique_sightings_48h} of ${item.threshold}`}
                            </span>
                          </div>
                          <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-line">
                            <div
                              className={`h-full rounded-full ${item.cluster_active ? "bg-stop-fill" : "bg-brand-fill"}`}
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

          <AgentActivity />

          <section id="history" aria-labelledby="history-heading" className="flex-1 border-b border-line p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 id="history-heading" className="text-[13px] font-semibold text-ink">
                  Recent checks
                </h2>
                <span
                  data-testid="ledger-count"
                  className="font-mono-tabular rounded-full border border-line bg-card px-2 py-0.5 text-[10.5px] font-medium text-ink-2"
                >
                  {logs.length}
                </span>
              </div>
              {logs.length > 0 && (
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="inline-flex items-center gap-1 rounded-lg border border-line-strong bg-card px-2 py-1 text-[11px] font-medium text-ink transition-colors hover:border-brand"
                  >
                    <Download className="h-3 w-3" strokeWidth={1.5} />
                    CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => clearScanLogs()}
                    className="inline-flex items-center rounded-lg border border-line-strong bg-card p-1.5 text-ink-3 transition-colors hover:border-stop hover:text-stop"
                    aria-label="Clear scan log"
                  >
                    <Trash2 className="h-3 w-3" strokeWidth={1.5} />
                  </button>
                </div>
              )}
            </div>

            {logs.length === 0 ? (
              <p className="mt-2.5 rounded-xl border border-dashed border-line-strong px-3 py-3 text-center text-[11px] leading-snug text-ink-3">
                Checked packs appear here on this device for CSV export.
              </p>
            ) : (
              <ul className="mt-2.5 space-y-1.5">
                {logs.slice(0, 20).map((item) => {
                  const badge = logBadge(item.verdict);
                  return (
                    <li key={item.scan_id} className="rounded-xl border border-line bg-card px-3 py-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <p className="min-w-0 truncate text-[12px] font-medium text-ink">{item.product_name}</p>
                        <span className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-medium ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </div>
                      <p className="font-mono-tabular mt-0.5 truncate text-[10.5px] text-ink-3">
                        {formatLogTime(item.scanned_at)} · {item.nafdac_reg_no || "No NRN"} · {item.lga}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section id="guide" aria-labelledby="guide-heading" className="p-3.5">
            <button
              type="button"
              onClick={() => setShowGuide((v) => !v)}
              aria-expanded={showGuide}
              className="flex w-full items-center justify-between gap-2 rounded-xl border border-line bg-card px-3 py-2 text-left text-xs font-medium text-ink transition-colors hover:border-brand"
            >
              <span id="guide-heading">What the answers mean &amp; MAS codes</span>
              {showGuide ? (
                <ChevronUp className="h-3.5 w-3.5 text-ink-3" strokeWidth={1.5} />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 text-ink-3" strokeWidth={1.5} />
              )}
            </button>

            {showGuide && (
              <div className="mt-3 space-y-3 px-1">
                <ul className="space-y-2.5">
                  {VERDICT_GUIDE.map((g) => {
                    const p = verdictPalette(g.verdict);
                    return (
                      <li key={g.verdict} className="flex items-start gap-2.5">
                        <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${p.soft}`}>
                          <p.Icon className="h-3.5 w-3.5" strokeWidth={1.5} />
                        </span>
                        <span className="min-w-0">
                          <span className={`block text-xs font-medium ${p.heading}`}>{p.label}</span>
                          <span className="mt-0.5 block text-[11px] leading-snug text-ink-2">{g.text}</span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
                <div className="rounded-xl border border-line bg-card p-3">
                  <p className="text-[11px] font-medium text-ink">MAS scratch-code shortcodes</p>
                  <ul className="font-mono-tabular mt-1.5 flex flex-wrap gap-x-2.5 gap-y-1 text-[11px] text-ink-2">
                    {catalog.mas_vendors.map((v) => (
                      <li key={`${v.vendor}-${v.shortcode}`}>
                        {v.vendor} {v.shortcode}
                      </li>
                    ))}
                  </ul>
                </div>
                <p className="font-mono-tabular text-[10.5px] leading-snug text-ink-3">
                  {catalog.sample_data ? "Real and sample records: " : ""}
                  {catalog.counts.nafdac_alerts} alerts · {catalog.counts.blacklisted_manufacturers} blacklisted ·{" "}
                  {catalog.counts.greenbook_records} registry · {catalog.counts.mas_vendors} MAS
                </p>
              </div>
            )}
          </section>
        </aside>

        {/* Main horizontal workspace on the right */}
        <main className="flex min-w-0 flex-1 flex-col">
          <div className="komb-grade min-h-0 flex-1 overflow-y-auto px-4 lg:px-7">
            <div className="mx-auto w-full max-w-5xl space-y-4 py-4 pb-6 sm:py-5">
              {catalog.sample_data && (
                <div
                  data-testid="sample-data-notice"
                  className="flex items-center gap-2 rounded-xl border border-line bg-card/80 px-3.5 py-1.5 text-[11.5px] text-ink-2 backdrop-blur-sm"
                >
                  <Info className="h-3.5 w-3.5 shrink-0 text-ink-3" strokeWidth={1.5} />
                  <p className="truncate">
                    <span className="font-semibold text-ink">Sample data.</span> The demo packs are fictional, patterned on 2026 NAFDAC alerts. Real packs are checked against real NAFDAC alerts and the live Greenbook.
                  </p>
                </div>
              )}
              {!isOnline && (
                <div
                  role="status"
                  className="flex items-center gap-2 rounded-xl border border-caution-line bg-caution-tint px-3.5 py-2 text-xs text-caution"
                >
                  <WifiOff className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                  <p>Offline: typed checks run locally. Photo reading and LGA radar resume online.</p>
                </div>
              )}

              {!hasConversation && (
                <div className="mx-auto max-w-3xl space-y-4">
                  <div className="flex flex-col items-center pt-1 text-center sm:pt-4">
                    <div className="w-20 sm:w-24">
                      <KombLens />
                    </div>
                    <h1 className="mt-3.5 max-w-[16ch] text-[28px] font-semibold leading-[1.08] tracking-[-0.03em] text-balance text-ink sm:text-[38px]">
                      Check a medicine before you take it
                    </h1>
                    <p className="mt-2 max-w-md text-[13.5px] leading-relaxed text-pretty text-ink-2 sm:text-[14.5px]">
                      Snap front and back. AI reads the label; plain code checks alerts, blacklists and the registry.
                    </p>
                  </div>
                  {renderSuggestions("cards")}
                </div>
              )}

              {ask && (
                <div key={ask.id} ref={scrollIntoViewEnd}>
                  <UserBubble ask={ask} />
                </div>
              )}

              {loading && <ThinkingBubble photo={ask?.kind === "photos"} seconds={elapsedSeconds} onCancel={cancelCheck} />}

              {result && vStyle && (
                <article
                  key={result.scan_id}
                  ref={revealResult}
                  data-testid="verdict-slip"
                  data-scan-id={result.scan_id}
                  data-verdict={result.verification.verdict}
                  data-mode={result.mode_used}
                  data-cache-hit={String(Boolean(result.vision_cache_hit))}
                  aria-labelledby="result-heading"
                  className="flex scroll-mt-4 gap-3 motion-safe:animate-rise"
                >
                  <AssistantAvatar />
                  <div className="min-w-0 flex-1 space-y-3">
                    {/* Claude / Perplexity collapsible reasoning & checks pill */}
                    <div>
                      <button
                        type="button"
                        onClick={() => setShowChecks((v) => !v)}
                        aria-expanded={showChecks}
                        className="inline-flex items-center gap-2 rounded-full border border-line bg-card px-3 py-1.5 text-xs text-ink-2 transition-colors hover:border-brand hover:text-ink"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 text-brand" strokeWidth={1.5} />
                        <span>
                          {readStep} · <span className="font-mono-tabular font-medium text-ink">{layerCount} code checks ({result.timings_ms.rules_ms}ms)</span>
                        </span>
                        {showChecks ? (
                          <ChevronUp className="h-3.5 w-3.5 text-ink-3" strokeWidth={1.5} />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5 text-ink-3" strokeWidth={1.5} />
                        )}
                      </button>

                      {showChecks && (
                        <ol className="mt-2 flex flex-wrap gap-1.5 rounded-2xl border border-line bg-card p-3">
                          {result.verification.layers_checked.map((layer) => {
                            const st = layerStatusStyle(layer.status);
                            return (
                              <li
                                key={layer.layer}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-raised/70 px-2.5 py-1 text-[11px]"
                              >
                                <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />
                                <span className="text-ink">{layer.label}</span>
                                <span className={`font-medium ${st.text}`}>{st.label}</span>
                              </li>
                            );
                          })}
                        </ol>
                      )}
                    </div>

                    {/* Row 1: Concise Horizontal Verdict Banner + Primary Actions */}
                    <div className={`rounded-tile border p-4 ${vStyle.card}`}>
                      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${vStyle.badge}`}>
                              <VerdictIcon className="h-3.5 w-3.5" strokeWidth={1.5} />
                              {vStyle.label}
                            </span>
                            <span className="font-mono-tabular text-[11px] text-ink-3">{result.scan_id}</span>
                          </div>
                          <h2
                            id="result-heading"
                            data-testid="verdict-headline"
                            tabIndex={-1}
                            className={`mt-2 text-base font-semibold leading-snug text-balance outline-none sm:text-lg ${vStyle.heading}`}
                          >
                            {result.verification.headline}
                          </h2>
                          <p className="mt-1 text-xs leading-relaxed text-ink-2">
                            {result.verification.verdict === "STOP_DO_NOT_TAKE"
                              ? "Set aside and do not take. Report this pack to NAFDAC."
                              : result.verification.verdict === "CAUTION_CHECK_FURTHER"
                                ? "Hold off. Verify misread fields below or ask a licensed pharmacist."
                                : result.verification.verdict === "INCOMPLETE_PHOTO"
                                  ? "Flip the box to capture the NAFDAC number, or type it below."
                                  : "No record matched. Not proof of purity: confirm with the silver MAS scratch code."}
                          </p>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-1.5 lg:justify-end">
                          {result.verification.verdict === "INCOMPLETE_PHOTO" && (
                            <button
                              type="button"
                              onClick={addBackPhoto}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-info-fill px-3 py-2 text-xs font-medium text-on-fill transition-colors hover:bg-info-fill/90"
                            >
                              <ImagePlus className="h-3.5 w-3.5" strokeWidth={1.5} />
                              Add back or side photo
                            </button>
                          )}

                          {result.verification.next_actions.nafdac_report_packet && (
                            <>
                              <button
                                type="button"
                                onClick={() => void copyReport(reportText)}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-stop-fill px-3 py-2 text-xs font-medium text-on-fill transition-colors hover:bg-stop-fill/90"
                              >
                                <FileText className="h-3.5 w-3.5" strokeWidth={1.5} />
                                <span aria-live="polite">{copiedReport ? "Copied" : "Copy report"}</span>
                              </button>
                              <a
                                href={`mailto:${result.verification.next_actions.nafdac_report_packet.email_to}?subject=${encodeURIComponent(
                                  result.verification.next_actions.nafdac_report_packet.subject
                                )}&body=${encodeURIComponent(result.verification.next_actions.nafdac_report_packet.body)}`}
                                className="inline-flex items-center gap-1 rounded-xl border border-line-strong bg-card px-2.5 py-2 text-xs font-medium text-ink transition-colors hover:border-ink-3"
                              >
                                <Mail className="h-3.5 w-3.5" strokeWidth={1.5} />
                                Email
                              </a>
                              <a
                                href={`tel:${result.verification.next_actions.nafdac_report_packet.phone_complaints}`}
                                className="font-mono-tabular inline-flex items-center gap-1 rounded-xl border border-line-strong bg-card px-2.5 py-2 text-xs font-medium text-ink transition-colors hover:border-ink-3"
                              >
                                <Phone className="h-3.5 w-3.5" strokeWidth={1.5} />
                                Call
                              </a>
                            </>
                          )}

                          {result.verification.next_actions.mas_sms_route?.sms_uri && (
                            <a
                              href={result.verification.next_actions.mas_sms_route.sms_uri}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-fill px-3 py-2 text-xs font-medium text-on-fill transition-colors hover:bg-brand-fill-hover"
                            >
                              <MessageSquare className="h-3.5 w-3.5" strokeWidth={1.5} />
                              SMS {result.verification.next_actions.mas_sms_route.shortcode}
                            </a>
                          )}

                          <button
                            type="button"
                            onClick={focusComposer}
                            className="inline-flex items-center gap-1 rounded-xl border border-line-strong bg-card px-2.5 py-2 text-xs font-medium text-ink transition-colors hover:border-brand"
                          >
                            <Camera className="h-3.5 w-3.5" strokeWidth={1.5} />
                            New
                          </button>
                        </div>
                      </div>

                      {copyFailed && (
                        <div className="mt-3 border-t border-stop-line pt-2.5">
                          <label htmlFor="nafdac-report-text" className="block text-[11px] text-ink-2">
                            Press and hold to copy report:
                          </label>
                          <textarea
                            id="nafdac-report-text"
                            readOnly
                            value={reportText}
                            rows={4}
                            autoFocus
                            onFocus={(e) => e.currentTarget.select()}
                            className="font-mono-tabular mt-1 w-full rounded-xl border border-line-strong bg-card p-2 text-[11px] text-ink"
                          />
                        </div>
                      )}
                    </div>

                    {result.mode_used === "offline_local" && (
                      <p className="flex items-center gap-2 rounded-xl border border-line bg-card px-3 py-1.5 text-[11.5px] text-ink-2">
                        <WifiOff className="h-3.5 w-3.5 shrink-0 text-ink-3" strokeWidth={1.5} />
                        Checked offline (not added to LGA radar).
                      </p>
                    )}

                    {/* Row 2: Compact Horizontal 2-Column Evidence & Packaging Cards */}
                    <div className="grid grid-cols-1 gap-3 xl:grid-cols-12">
                      {/* Left (7 cols): Registry 3-way check + compact findings */}
                      <div className="min-w-0 space-y-2.5 xl:col-span-7">
                        {gbComp && (
                          <div
                            data-testid="greenbook-comparison"
                            data-match={String(gbComp.match)}
                            data-mismatch={gbComp.mismatch ?? ""}
                            className={`rounded-2xl border bg-card p-3.5 ${
                              gbComp.match ? "border-safe-line" : gbComp.mismatch === "maker" ? "border-caution-line" : "border-stop-line"
                            }`}
                          >
                            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-ink">
                                Registry · <span className="font-mono-tabular">{gbComp.reg_no}</span>
                              </span>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10.5px] font-medium ${
                                  gbComp.match
                                    ? "bg-safe-tint text-safe"
                                    : gbComp.mismatch === "maker"
                                      ? "bg-caution-tint text-caution"
                                      : "bg-stop-tint text-stop"
                                }`}
                              >
                                {gbComp.match ? "Match" : gbComp.mismatch === "maker" ? "Maker differs" : "Stolen number"}
                              </span>
                            </div>
                            <div className="grid gap-2 sm:grid-cols-2">
                              <div className="rounded-xl bg-raised px-2.5 py-2 text-xs">
                                <p className="text-[10px] uppercase tracking-wide text-ink-3">On this pack</p>
                                <p className="mt-0.5 truncate font-medium text-ink">{gbComp.scanned_product}</p>
                                <p className="truncate text-[11px] text-ink-2">{gbComp.scanned_manufacturer}</p>
                              </div>
                              <div
                                className={`rounded-xl px-2.5 py-2 text-xs ${
                                  gbComp.match ? "bg-safe-tint" : gbComp.mismatch === "maker" ? "bg-caution-tint" : "bg-stop-tint"
                                }`}
                              >
                                <p className="text-[10px] uppercase tracking-wide text-ink-3">Registered owner</p>
                                <p className="mt-0.5 truncate font-medium text-ink">{gbComp.official_product}</p>
                                <p className="truncate text-[11px] text-ink-2">{gbComp.official_manufacturer}</p>
                              </div>
                            </div>
                          </div>
                        )}

                        {result.verification.findings.length > 0 && (
                          <ul className="space-y-1.5">
                            {result.verification.findings.map((f, idx) => (
                              <li
                                key={`${f.code}-${idx}`}
                                data-testid="finding"
                                data-code={f.code}
                                className="rounded-xl border border-line bg-card px-3 py-2.5 text-xs"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <p className="font-medium text-ink">{f.title}</p>
                                  {f.source_url && (
                                    <a
                                      href={f.source_url}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="rounded-md border border-line bg-raised px-1.5 py-0.5 text-left text-[10.5px] font-medium text-brand hover:border-brand"
                                    >
                                      {sourceLinkText(f)}
                                    </a>
                                  )}
                                </div>
                                <p className="mt-0.5 text-[11.5px] leading-snug text-ink-2">{f.detail}</p>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      {/* Right (5 cols): Label read + Inline edit + 1-line ADR */}
                      <div className="min-w-0 space-y-2.5 xl:col-span-5">
                        <div className="rounded-2xl border border-line bg-card p-3.5">
                          <div className="mb-2 flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-ink">Pack label</span>
                            <button
                              type="button"
                              onClick={() => setEditingRead((v) => !v)}
                              className="inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-[11px] font-medium text-brand hover:text-brand-hover"
                            >
                              <Pencil className="h-3 w-3" strokeWidth={1.5} />
                              {editingRead ? "Cancel" : "Correct a misread digit"}
                            </button>
                          </div>

                          {!editingRead &&
                            result.extracted.low_confidence_fields &&
                            result.extracted.low_confidence_fields.length > 0 && (
                              <p className="mb-2 rounded-lg border border-caution-line bg-caution-tint px-2.5 py-1.5 text-[11px] text-caution">
                                Unclear:{" "}
                                <span className="font-mono-tabular font-medium">
                                  {result.extracted.low_confidence_fields.join(", ")}
                                </span>
                              </p>
                            )}

                          {editingRead ? (
                            <form onSubmit={handleInlineRecheck} className="space-y-2">
                              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                                <input value={editProduct} onChange={(e) => setEditProduct(e.target.value)} placeholder="Product name" className={`sm:col-span-2 ${fieldClass}`} />
                                <input value={editNrn} onChange={(e) => setEditNrn(e.target.value)} placeholder="NAFDAC reg no" className={`font-mono-tabular ${fieldClass}`} />
                                <input value={editBatch} onChange={(e) => setEditBatch(e.target.value)} placeholder="Batch no" className={`font-mono-tabular ${fieldClass}`} />
                                <input value={editExp} onChange={(e) => setEditExp(e.target.value)} placeholder="Expiry (e.g. AUG 2027)" className={`font-mono-tabular ${fieldClass}`} />
                                <input value={editMaker} onChange={(e) => setEditMaker(e.target.value)} placeholder="Manufacturer" className={fieldClass} />
                              </div>
                              <button
                                type="submit"
                                disabled={loading}
                                className="w-full rounded-xl bg-brand-fill px-3 py-2 text-xs font-medium text-on-fill transition-colors hover:bg-brand-fill-hover disabled:opacity-50"
                              >
                                Re-check rules instantly (no extra AI call)
                              </button>
                            </form>
                          ) : (
                            <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                              <div className="col-span-2">
                                <dt className="text-[10px] uppercase tracking-wide text-ink-3">Medicine</dt>
                                <dd className="mt-0.5 truncate font-medium text-ink">{result.extracted.product_name || "Unreadable"}</dd>
                              </div>
                              <div>
                                <dt className="text-[10px] uppercase tracking-wide text-ink-3">NAFDAC no</dt>
                                <dd className="font-mono-tabular mt-0.5 font-medium text-ink">{result.extracted.nafdac_reg_no || "None"}</dd>
                              </div>
                              <div>
                                <dt className="text-[10px] uppercase tracking-wide text-ink-3">Batch</dt>
                                <dd className="font-mono-tabular mt-0.5 font-medium text-ink">{result.extracted.batch_no || "None"}</dd>
                              </div>
                              <div>
                                <dt className="text-[10px] uppercase tracking-wide text-ink-3">Expiry</dt>
                                <dd className="font-mono-tabular mt-0.5 font-medium text-ink">{result.extracted.exp_date || "None"}</dd>
                              </div>
                              <div>
                                <dt className="text-[10px] uppercase tracking-wide text-ink-3">Maker</dt>
                                <dd className="mt-0.5 truncate text-ink" title={result.extracted.stated_manufacturer || undefined}>
                                  {result.extracted.stated_manufacturer || "None"}
                                </dd>
                              </div>
                            </dl>
                          )}
                        </div>

                        {result.verification.next_actions.mas_sms_route && !result.verification.next_actions.mas_sms_route.sms_uri && (
                          <div className="rounded-xl border border-line bg-card px-3 py-2.5">
                            <p className="text-[11px] font-medium text-ink">MAS scratch-code SMS</p>
                            <div className="mt-1.5 flex flex-wrap gap-1.5">
                              {result.verification.next_actions.mas_sms_route.all_providers.map((p) => (
                                <a
                                  key={p.shortcode}
                                  href={`sms:${p.shortcode}`}
                                  className="font-mono-tabular rounded-lg border border-line bg-raised px-2 py-0.5 text-[10.5px] text-ink hover:border-brand"
                                >
                                  {p.vendor} {p.shortcode}
                                </a>
                              ))}
                            </div>
                          </div>
                        )}

                        <p className="rounded-xl border border-line bg-card px-3 py-2 text-[11px] text-ink-2">
                          <span className="font-medium text-ink">Feel unwell?</span> Free SMS{" "}
                          <span className="font-mono-tabular font-medium text-ink">PRASCOR 20543</span>
                          {result.verification.next_actions.nafdac_report_packet && (
                            <>
                              {" · "}
                              <a
                                href={result.verification.next_actions.nafdac_report_packet.med_safety_url}
                                target="_blank"
                                rel="noreferrer"
                                className="font-medium text-brand underline underline-offset-2"
                              >
                                Med Safety
                              </a>
                            </>
                          )}
                        </p>
                      </div>
                    </div>
                  </div>
                </article>
              )}

              {uiError && (
                <div key={errorKey(uiError)} data-testid="error-banner" className="mx-auto max-w-3xl">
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
            </div>
          </div>

          {/* The composer: photos, typed details and samples, docked at the bottom */}
          <div className="komb-composer-dock shrink-0 border-t border-line/80 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5 lg:px-7">
            <div className="mx-auto w-full max-w-4xl space-y-2">
              {hasConversation && renderSuggestions("strip")}

              {showManual && (
                <div ref={manualRef} className="rounded-tile border border-line-strong bg-card p-3 shadow-composer motion-safe:animate-rise">
                  <div className="mb-2.5 flex items-center justify-between gap-3 px-1">
                    <p className="text-sm font-medium text-ink">Type what is printed on the pack</p>
                    <button
                      type="button"
                      onClick={() => setShowManual(false)}
                      aria-label="Close typed entry"
                      className="rounded-lg p-1.5 text-ink-3 transition-colors hover:bg-raised hover:text-ink"
                    >
                      <X className="h-4 w-4" strokeWidth={1.5} />
                    </button>
                  </div>
                  <form onSubmit={handleManualSubmit} className="space-y-2.5">
                    <div className="grid max-h-[42dvh] grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2">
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
                      className="w-full rounded-xl bg-brand-fill px-4 py-2.5 text-sm font-medium text-on-fill transition-colors hover:bg-brand-fill-hover disabled:opacity-50"
                    >
                      Check against NAFDAC rules
                    </button>
                  </form>
                </div>
              )}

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

              <div className="rounded-tile border border-line-strong bg-card p-2.5 shadow-composer">
                {photoCount > 0 ? (
                  <div className="flex items-center gap-2.5 px-1 pb-2.5 pt-0.5">
                    {[frontPhoto, backPhoto].map((p) =>
                      p ? (
                        <div key={p.slot} className="relative h-16 w-16 overflow-hidden rounded-xl border border-line">
                          <img
                            src={p.previewUrl}
                            alt={p.slot === "front" ? "Front label of medicine pack" : "Back or side label of medicine pack"}
                            className="komb-pack-thumb h-full w-full object-cover"
                          />
                          <span className="absolute bottom-1 left-1 rounded bg-black/75 px-1 text-[10px] font-medium text-white">
                            {p.slot === "front" ? "Front" : "Back"}
                          </span>
                          <button
                            type="button"
                            onClick={() => (p.slot === "front" ? setFrontPhoto(null) : setBackPhoto(null))}
                            className="absolute right-0.5 top-0.5 rounded-md bg-black/75 p-1.5 text-white transition-colors hover:bg-black"
                            aria-label={p.slot === "front" ? "Remove front photo" : "Remove back photo"}
                          >
                            <X className="h-3 w-3" strokeWidth={1.5} />
                          </button>
                        </div>
                      ) : null
                    )}
                    <p className="min-w-0 text-xs leading-relaxed text-ink-2">
                      {photoSource ?? (photoCount === 2 ? "Both sides added" : frontPhoto ? "Now add the back or side" : "Add the front too")}
                    </p>
                  </div>
                ) : (
                  <p className="px-2 pb-1.5 pt-0.5 text-xs text-ink-3">
                    {isOnline ? "Snap front & back, or pick a sample" : "Offline: type the pack details"}
                  </p>
                )}

                <div className="flex items-center gap-1.5">
                  <button
                    ref={frontButtonRef}
                    type="button"
                    disabled={loading || !isOnline}
                    onClick={() => frontInputRef.current?.click()}
                    aria-label="Front panel photo"
                    className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors disabled:opacity-45 sm:text-[13px] ${
                      frontPhoto
                        ? "border-brand/40 bg-brand-tint text-brand"
                        : "border-dashed border-line-strong bg-raised/70 text-ink-2 hover:border-brand hover:bg-brand-tint/60 hover:text-brand"
                    }`}
                  >
                    <Camera className="h-4 w-4" strokeWidth={1.5} />
                    <span className="hidden sm:inline">Front</span>
                  </button>
                  <button
                    type="button"
                    disabled={loading || !isOnline}
                    onClick={() => backInputRef.current?.click()}
                    aria-label="Back or side panel photo"
                    className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors disabled:opacity-45 sm:text-[13px] ${
                      backPhoto
                        ? "border-brand/40 bg-brand-tint text-brand"
                        : "border-dashed border-line-strong bg-raised/70 text-ink-2 hover:border-brand hover:bg-brand-tint/60 hover:text-brand"
                    }`}
                  >
                    <ImagePlus className="h-4 w-4" strokeWidth={1.5} />
                    <span className="hidden sm:inline">Back</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => (showManual ? setShowManual(false) : openManualEntry())}
                    aria-expanded={showManual}
                    aria-label="Cut blister strip or offline? Enter pack details manually"
                    className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors sm:text-[13px] ${
                      showManual
                        ? "border-brand/40 bg-brand-tint text-brand"
                        : "border-line bg-raised/50 text-ink-2 hover:border-line-strong hover:text-ink"
                    }`}
                  >
                    <Keyboard className="h-4 w-4" strokeWidth={1.5} />
                    <span className="hidden sm:inline">Type</span>
                  </button>
                  <span className="font-mono-tabular ml-auto px-1 text-[11px] text-ink-3">{photoCount}/2 loaded</span>
                  <button
                    type="button"
                    data-testid="scan-photos"
                    disabled={loading || photoCount === 0 || !isOnline || rateLimitSecondsLeft > 0}
                    onClick={handleScanPhotos}
                    className="inline-flex h-9 items-center gap-2 rounded-xl bg-brand-fill px-4 text-xs font-medium text-on-fill transition-colors hover:bg-brand-fill-hover disabled:cursor-not-allowed disabled:border disabled:border-line disabled:bg-raised disabled:text-ink-3 sm:text-[13px]"
                  >
                    {loading ? (
                      <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
                    ) : rateLimitSecondsLeft > 0 ? (
                      <>
                        <Clock className="h-4 w-4" strokeWidth={1.5} />
                        {rateLimitSecondsLeft}s
                      </>
                    ) : (
                      <>
                        <span className="hidden sm:inline">
                          {photoCount === 2 ? "Check both photos" : photoCount === 1 ? "Check photo" : "Check"}
                        </span>
                        <ArrowUp className="h-4 w-4" strokeWidth={1.5} />
                      </>
                    )}
                  </button>
                </div>

                <div className="mt-1 flex items-center gap-1.5 border-t border-line px-2 pt-1.5 text-xs text-ink-3">
                  <MapPin className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                  <label htmlFor="komb-lga" className="sr-only">
                    Kwara LGA
                  </label>
                  <select
                    id="komb-lga"
                    data-testid="lga-select"
                    value={lga}
                    onChange={(e) => setLga(e.target.value)}
                    className="min-w-0 rounded-md bg-transparent py-1 text-xs text-ink-2 outline-none"
                  >
                    {catalog.kwara_lgas.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                  <span aria-hidden="true">·</span>
                  <input
                    type="text"
                    aria-label="Ward or pharmacy area (optional)"
                    placeholder="Ward (optional)"
                    value={ward}
                    onChange={(e) => setWard(e.target.value)}
                    className="min-w-0 flex-1 bg-transparent py-1 text-xs text-ink-2 placeholder:text-ink-3 outline-none"
                  />
                </div>
              </div>
              <p className="hidden text-center text-[11px] text-ink-3 sm:block">
                AI reads labels · Plain code decides · Never certifies purity
              </p>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
