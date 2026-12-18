"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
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
  Phone,
  Radio,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Wifi,
  WifiOff,
  X,
  XCircle,
} from "lucide-react";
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
  active_clusters: number;
  total_tracked_batches: number;
  items: ActiveRadarFeedItem[];
}

interface CapturedPhoto extends ImagePayloadItem {
  previewUrl: string;
  slot: "front" | "back";
}

const LOGS_STORAGE_KEY = "komb_recent_scans_v2";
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

function compressImageToJpeg(file: Blob): Promise<{
  base64: string;
  mime_type: "image/jpeg";
  previewUrl: string;
}> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Could not decode image."));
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
          reject(new Error("Canvas unavailable for image compression."));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
        const base64 = dataUrl.split(",")[1] || "";
        resolve({ base64, mime_type: "image/jpeg", previewUrl: dataUrl });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function verdictStyles(verdict: VerdictLevel) {
  switch (verdict) {
    case "STOP_DO_NOT_TAKE":
      return {
        border: "border-red-600/70",
        bg: "bg-red-950/50",
        badge: "bg-red-600 text-white",
        title: "text-red-300",
        icon: ShieldAlert,
      };
    case "CAUTION_CHECK_FURTHER":
      return {
        border: "border-amber-500/70",
        bg: "bg-amber-950/40",
        badge: "bg-amber-500 text-black",
        title: "text-amber-300",
        icon: AlertTriangle,
      };
    case "INCOMPLETE_PHOTO":
      return {
        border: "border-sky-500/70",
        bg: "bg-sky-950/40",
        badge: "bg-sky-600 text-white",
        title: "text-sky-300",
        icon: ImagePlus,
      };
    default:
      return {
        border: "border-emerald-700/60",
        bg: "bg-zinc-900",
        badge: "bg-emerald-700 text-white",
        title: "text-emerald-300",
        icon: ShieldCheck,
      };
  }
}

function layerBadge(status: LayerStatus) {
  if (status === "FAIL")
    return { cls: "text-red-400 border-red-800/80 bg-red-950/40", Icon: XCircle };
  if (status === "WARN")
    return { cls: "text-amber-400 border-amber-800/80 bg-amber-950/40", Icon: AlertTriangle };
  if (status === "PASS")
    return { cls: "text-emerald-400 border-emerald-800/70 bg-emerald-950/30", Icon: CheckCircle2 };
  return { cls: "text-zinc-300 border-zinc-700 bg-zinc-900", Icon: Clock };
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
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<ScanResponse | null>(null);
  const [logs, setLogs] = useState<ClientLogRecord[]>([]);
  const [radarFeed, setRadarFeed] = useState<RadarFeedResponse | null>(null);
  const [radarLoading, setRadarLoading] = useState<boolean>(false);
  const [showManual, setShowManual] = useState<boolean>(false);
  const [copiedReport, setCopiedReport] = useState<boolean>(false);

  const [frontPhoto, setFrontPhoto] = useState<CapturedPhoto | null>(null);
  const [backPhoto, setBackPhoto] = useState<CapturedPhoto | null>(null);

  // Manual cut-strip / offline fallback form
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
      if (res.ok) {
        setRadarFeed((await res.json()) as RadarFeedResponse);
      }
    } catch {
      // offline — ignore gracefully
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
    payload: Record<string, unknown>,
    offlineFallback?: () => ScanResponse
  ) {
    setLoading(true);
    setErrorMsg(null);
    setCopiedReport(false);

    try {
      const res = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...payload,
          lga,
          ward: ward.trim() || undefined,
          device_id: deviceId || getOrCreateDeviceId(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.message || `Request failed (${res.status}).`);
        setLoading(false);
        return;
      }

      const scanRes = data as ScanResponse;
      setResult(scanRes);
      persistLog(scanRes.record_for_client_log);
      void refreshRadarFeed();
    } catch {
      if (offlineFallback) {
        const localRes = offlineFallback();
        setResult(localRes);
        persistLog(localRes.record_for_client_log);
      } else {
        setErrorMsg(
          "Offline or server unreachable. Camera OCR requires internet — use Manual Entry or the offline-safe demo fixtures below."
        );
      }
    } finally {
      setLoading(false);
    }
  }

  async function handlePhotoPick(
    slot: "front" | "back",
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    setErrorMsg(null);

    try {
      const compressed = await compressImageToJpeg(file);
      const captured: CapturedPhoto = { ...compressed, slot };
      if (slot === "front") {
        setFrontPhoto(captured);
      } else {
        setBackPhoto(captured);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not process selected photo.");
    }
  }

  async function handleLoadOfficialPhoto(sample: OfficialSamplePhoto) {
    setLoadingSampleId(sample.id);
    setErrorMsg(null);
    try {
      const fRes = await fetch(sample.front_url);
      if (!fRes.ok) throw new Error("Could not load official pack photo.");
      const fBlob = await fRes.blob();
      const fComp = await compressImageToJpeg(fBlob);
      setFrontPhoto({ ...fComp, slot: "front" });

      if (sample.back_url) {
        const bRes = await fetch(sample.back_url);
        if (!bRes.ok) throw new Error("Could not load back pack photo.");
        const bBlob = await bRes.blob();
        const bComp = await compressImageToJpeg(bBlob);
        setBackPhoto({ ...bComp, slot: "back" });
      } else {
        setBackPhoto(null);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to load official sample photo.");
    } finally {
      setLoadingSampleId(null);
    }
  }

  async function handleScanPhotos() {
    const selected = [frontPhoto, backPhoto].filter((p): p is CapturedPhoto => Boolean(p));
    if (selected.length === 0) {
      setErrorMsg("Capture at least one medicine pack photo first.");
      return;
    }
    await callScanApi({
      mode: "image",
      images: selected.map((p) => ({ base64: p.base64, mime_type: p.mime_type })),
    });
  }

  async function handleFixture(fixtureId: string) {
    const fixture = getFixtureById(fixtureId);
    await callScanApi(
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
    try {
      await navigator.clipboard.writeText(text);
      setCopiedReport(true);
      setTimeout(() => setCopiedReport(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  }

  const vStyle = result ? verdictStyles(result.verification.verdict) : null;
  const VerdictIcon = vStyle?.icon ?? ShieldCheck;
  const photoCount = (frontPhoto ? 1 : 0) + (backPhoto ? 1 : 0);

  return (
    <main className="mx-auto max-w-xl px-4 pb-16 pt-6">
      {/* Header */}
      <header className="mb-5 flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Komb</h1>
          <p className="text-xs text-zinc-400">
            AI reads both sides of the box. Hard NAFDAC rules verify it. Shared radar warns your LGA.
          </p>
        </div>
        <div
          className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
            isOnline
              ? "border-zinc-700 bg-zinc-900 text-zinc-200"
              : "border-amber-700 bg-amber-950/50 text-amber-300"
          }`}
        >
          {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
          <span>{isOnline ? "Online + Radar" : "Offline (Manual)"}</span>
        </div>
      </header>

      {/* Honest Offline Note */}
      {!isOnline && (
        <div className="mb-4 rounded-xl border border-amber-800/80 bg-amber-950/40 p-3 text-xs text-amber-200">
          Offline mode active: <strong>Manual Entry</strong> and{" "}
          <strong>NAFDAC deterministic checks</strong> work 100% offline. Live camera OCR and
          cross-device LGA Radar require network access.
        </div>
      )}

      {/* LGA Selector */}
      <section className="mb-4 grid grid-cols-2 gap-2.5 rounded-xl border border-zinc-800 bg-[#141417] p-3">
        <div>
          <label className="mb-1 flex items-center gap-1 text-[11px] font-medium text-zinc-400">
            <MapPin className="h-3 w-3" /> Kwara LGA
          </label>
          <select
            value={lga}
            onChange={(e) => setLga(e.target.value)}
            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-2 text-sm text-zinc-100 outline-none focus:border-zinc-400"
          >
            {catalog.kwara_lgas.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-zinc-400">
            Ward / Area (optional)
          </label>
          <input
            type="text"
            placeholder="e.g. Tanke"
            value={ward}
            onChange={(e) => setWard(e.target.value)}
            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 outline-none focus:border-zinc-400"
          />
        </div>
      </section>

      {/* Primary 2-Photo Capture Box */}
      <section className="mb-4 rounded-xl border border-zinc-800 bg-[#141417] p-4">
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
          <span className="text-xs font-semibold text-zinc-200">
            Snap Medicine Pack (Front + Back/Side)
          </span>
          <span className="text-[11px] text-zinc-500">1–2 photos</span>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {/* Front Photo Slot */}
          <div className="relative">
            {frontPhoto ? (
              <div className="relative overflow-hidden rounded-xl border border-zinc-700 bg-zinc-950">
                <img
                  src={frontPhoto.previewUrl}
                  alt="Front of medicine pack"
                  className="h-28 w-full object-cover"
                />
                <span className="absolute bottom-1 left-1 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-medium text-white">
                  1. Front
                </span>
                <button
                  type="button"
                  onClick={() => setFrontPhoto(null)}
                  className="absolute right-1 top-1 rounded-full bg-black/75 p-1 text-zinc-200 hover:text-white"
                  aria-label="Remove front photo"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={loading || !isOnline}
                onClick={() => frontInputRef.current?.click()}
                className="flex h-28 w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-zinc-700 bg-zinc-950 p-2 text-center transition hover:border-zinc-500 disabled:opacity-50"
              >
                <Camera className="h-5 w-5 text-zinc-300" />
                <span className="text-xs font-medium text-zinc-200">1. Front Label</span>
                <span className="text-[10px] text-zinc-500">Brand & strength</span>
              </button>
            )}
          </div>

          {/* Back / Side Photo Slot */}
          <div className="relative">
            {backPhoto ? (
              <div className="relative overflow-hidden rounded-xl border border-zinc-700 bg-zinc-950">
                <img
                  src={backPhoto.previewUrl}
                  alt="Back or side of medicine pack"
                  className="h-28 w-full object-cover"
                />
                <span className="absolute bottom-1 left-1 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-medium text-white">
                  2. Back / Side
                </span>
                <button
                  type="button"
                  onClick={() => setBackPhoto(null)}
                  className="absolute right-1 top-1 rounded-full bg-black/75 p-1 text-zinc-200 hover:text-white"
                  aria-label="Remove back photo"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={loading || !isOnline}
                onClick={() => backInputRef.current?.click()}
                className="flex h-28 w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-zinc-700 bg-zinc-950 p-2 text-center transition hover:border-zinc-500 disabled:opacity-50"
              >
                <ImagePlus className="h-5 w-5 text-zinc-400" />
                <span className="text-xs font-medium text-zinc-300">2. Back / Side</span>
                <span className="text-[10px] text-zinc-500">NAFDAC No, Batch, MAS</span>
              </button>
            )}
          </div>
        </div>

        <button
          type="button"
          disabled={loading || photoCount === 0 || !isOnline}
          onClick={handleScanPhotos}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-semibold text-black transition hover:bg-zinc-200 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Reading label & running 5 NAFDAC layers...
            </>
          ) : (
            <>
              <ShieldCheck className="h-4 w-4" />
              Verify{" "}
              {photoCount === 2 ? "Both Photos" : photoCount === 1 ? "Photo" : "Medicine Pack"}
            </>
          )}
        </button>

        {/* Official NAFDAC Seizure & Real Pack Photo Loader (Live Vision Testing) */}
        <div className="mt-4">
          <p className="mb-2 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
            <Sparkles className="h-3 w-3" /> Load Official 2026 NAFDAC / Emzor Photos (Live Vision)
          </p>
          <div className="grid grid-cols-2 gap-2">
            {catalog.sample_photos.map((sample) => (
              <button
                key={sample.id}
                type="button"
                disabled={loading || loadingSampleId !== null}
                onClick={() => handleLoadOfficialPhoto(sample)}
                className="flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950 p-1.5 text-left transition hover:border-zinc-600 hover:bg-zinc-900 disabled:opacity-50"
              >
                <img
                  src={sample.front_url}
                  alt={sample.label}
                  className="h-10 w-10 shrink-0 rounded object-cover"
                />
                <div className="min-w-0">
                  <div className="truncate text-[11px] font-semibold text-zinc-100">
                    {loadingSampleId === sample.id ? "Loading..." : sample.label}
                  </div>
                  <div className="truncate text-[10px] text-zinc-400">{sample.subtitle}</div>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* 5 Offline-Safe Verified Deterministic Scenarios */}
        <div className="mt-4 border-t border-zinc-800 pt-3">
          <p className="mb-2 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
            <Upload className="h-3 w-3" /> Instant Deterministic Scenarios (Offline-Safe)
          </p>
          <div className="grid grid-cols-2 gap-2">
            {catalog.fixtures.map((f) => (
              <button
                key={f.id}
                type="button"
                disabled={loading}
                onClick={() => handleFixture(f.id)}
                className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-left transition hover:border-zinc-500 hover:bg-zinc-900 disabled:opacity-50"
              >
                <div className="text-xs font-semibold text-zinc-100">{f.label}</div>
                <div className="text-[11px] text-zinc-400">{f.subtitle}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Manual Cut-Strip / Offline Entry Drawer */}
        <div className="mt-4 border-t border-zinc-800 pt-3">
          <button
            type="button"
            onClick={() => setShowManual((v) => !v)}
            className="flex w-full items-center justify-between text-xs font-medium text-zinc-300 hover:text-white"
          >
            <span>Cut blister strip or offline? Enter details manually</span>
            {showManual ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>

          {showManual && (
            <form onSubmit={handleManualSubmit} className="mt-3 space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  placeholder="Product name"
                  className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-2 text-xs text-white placeholder:text-zinc-600"
                />
                <input
                  value={manualIngredient}
                  onChange={(e) => setManualIngredient(e.target.value)}
                  placeholder="Active ingredient"
                  className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-2 text-xs text-white placeholder:text-zinc-600"
                />
                <input
                  value={manualRegNo}
                  onChange={(e) => setManualRegNo(e.target.value)}
                  placeholder="NAFDAC No (e.g. 04-0411)"
                  className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-2 text-xs text-white placeholder:text-zinc-600"
                />
                <input
                  value={manualBatchNo}
                  onChange={(e) => setManualBatchNo(e.target.value)}
                  placeholder="Batch No (e.g. BN600)"
                  className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-2 text-xs text-white placeholder:text-zinc-600"
                />
                <input
                  value={manualMaker}
                  onChange={(e) => setManualMaker(e.target.value)}
                  placeholder="Manufacturer / Marketer"
                  className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-2 text-xs text-white placeholder:text-zinc-600"
                />
                <input
                  value={manualExp}
                  onChange={(e) => setManualExp(e.target.value)}
                  placeholder="Expiry (e.g. AUG 2027, 08/27)"
                  className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-2 text-xs text-white placeholder:text-zinc-600"
                />
                <select
                  value={manualHasAddress}
                  onChange={(e) =>
                    setManualHasAddress(e.target.value as "unknown" | "yes" | "no")
                  }
                  className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-2 text-xs text-zinc-200"
                >
                  <option value="unknown">Factory address?</option>
                  <option value="yes">Street address printed</option>
                  <option value="no">Missing street address</option>
                </select>
                <select
                  value={manualHasMas}
                  onChange={(e) => setManualHasMas(e.target.value as "unknown" | "yes" | "no")}
                  className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-2 text-xs text-zinc-200"
                >
                  <option value="unknown">MAS scratch panel?</option>
                  <option value="yes">Has scratch panel</option>
                  <option value="no">No scratch panel</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-lg border border-zinc-600 bg-zinc-800 px-3 py-2 text-xs font-semibold text-white hover:bg-zinc-700 disabled:opacity-50"
              >
                Run Deterministic NAFDAC Check
              </button>
            </form>
          )}
        </div>
      </section>

      {/* Error Banner */}
      {errorMsg && (
        <div className="mb-4 rounded-xl border border-red-800 bg-red-950/50 p-3 text-xs text-red-200">
          {errorMsg}
        </div>
      )}

      {/* Verdict Card */}
      {result && vStyle && (
        <section className={`mb-5 rounded-xl border p-4 ${vStyle.border} ${vStyle.bg}`}>
          <div className="flex items-start gap-2.5">
            <VerdictIcon className={`mt-0.5 h-5 w-5 shrink-0 ${vStyle.title}`} />
            <div>
              <span
                className={`inline-block rounded px-2 py-0.5 text-[10px] font-bold uppercase ${vStyle.badge}`}
              >
                {result.verification.verdict.replace(/_/g, " ")}
              </span>
              <h2 className={`mt-1.5 text-sm font-bold leading-snug ${vStyle.title}`}>
                {result.verification.headline}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-zinc-300">
                {result.verification.next_step_summary}
              </p>
            </div>
          </div>

          {result.verification.verdict === "INCOMPLETE_PHOTO" && (
            <button
              type="button"
              onClick={() => backInputRef.current?.click()}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
            >
              <ImagePlus className="h-3.5 w-3.5" />
              Add Back / Side Photo Now
            </button>
          )}

          {/* Extracted Pack Snapshot */}
          <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 rounded-lg bg-black/40 p-2.5 text-[11px] text-zinc-300">
            <div>
              <span className="text-zinc-500">Product:</span>{" "}
              {result.extracted.product_name || "Unreadable"}
            </div>
            <div>
              <span className="text-zinc-500">NRN:</span>{" "}
              {result.extracted.nafdac_reg_no || "Not visible"}
            </div>
            <div>
              <span className="text-zinc-500">Batch:</span>{" "}
              {result.extracted.batch_no || "Not visible"}
            </div>
            <div>
              <span className="text-zinc-500">Exp:</span>{" "}
              {result.extracted.exp_date || "Unreadable"}
            </div>
            <div className="col-span-2">
              <span className="text-zinc-500">Maker:</span>{" "}
              {result.extracted.stated_manufacturer || "Unreadable"}
            </div>
          </div>

          {/* Live Shared 48h LGA Outbreak Radar Box */}
          {result.verification.radar && result.verification.radar.batch_key && (
            <div
              className={`mt-3 rounded-lg border p-2.5 text-xs ${
                result.verification.radar.cluster_active
                  ? "border-red-700/80 bg-red-950/50 text-red-200"
                  : "border-zinc-700/80 bg-black/30 text-zinc-300"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <Radio className="h-3.5 w-3.5" />
                  48h LGA Radar ({result.verification.radar.lga})
                </span>
                <span className="rounded bg-black/50 px-1.5 py-0.5 text-[10px] font-semibold">
                  {result.verification.radar.unique_sightings_48h}/
                  {result.verification.radar.threshold} unique devices
                </span>
              </div>
              <p className="mt-1 text-[11px] text-zinc-400">
                Batch {result.verification.radar.batch_key} •{" "}
                {result.verification.radar.backend === "upstash_redis"
                  ? "Shared Redis"
                  : result.verification.radar.backend === "local_file"
                    ? "Shared Server Store"
                    : "Offline"}
                {result.verification.radar.duplicate_suppressed
                  ? " • Repeat scan from this device deduplicated"
                  : result.verification.radar.counted_this_device
                    ? " • Sighting logged from this device"
                    : ""}
              </p>
            </div>
          )}

          {/* Timing & Mode Metadata */}
          <div className="mt-2.5 flex flex-wrap gap-3 text-[11px] text-zinc-400">
            <span>Mode: {result.mode_used}</span>
            {result.model_used && <span>Model: {result.model_used}</span>}
            <span>Vision: {result.timings_ms.vision_ms}ms</span>
            <span>Rules: {result.timings_ms.rules_ms}ms</span>
          </div>

          {/* 5-Layer Status Pills */}
          <div className="mt-3 flex flex-wrap gap-1.5">
            {result.verification.layers_checked.map((layer) => {
              const { cls, Icon } = layerBadge(layer.status);
              return (
                <span
                  key={layer.layer}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-medium ${cls}`}
                >
                  <Icon className="h-3 w-3" />
                  {layer.label}
                </span>
              );
            })}
          </div>

          {/* Findings List */}
          <ul className="mt-3 space-y-2">
            {result.verification.findings.map((f, idx) => (
              <li
                key={`${f.code}-${idx}`}
                className="rounded-lg border border-white/10 bg-black/30 p-2.5 text-xs text-zinc-200"
              >
                <div className="mb-0.5 flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wide text-zinc-400">
                  <span>{f.code}</span>
                  <span>{f.severity}</span>
                </div>
                <p className="leading-relaxed text-zinc-200">{f.detail}</p>
                {f.source_url && (
                  <a
                    href={f.source_url}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 inline-block text-[10px] text-zinc-400 underline hover:text-white"
                  >
                    Official NAFDAC Reference
                  </a>
                )}
              </li>
            ))}
          </ul>

          {/* Action Routes */}
          <div className="mt-4 space-y-2.5 border-t border-white/10 pt-3">
            {result.verification.next_actions.mas_sms_route && (
              <div className="rounded-lg border border-zinc-700 bg-zinc-950/90 p-3">
                <p className="text-xs font-semibold text-white">
                  MAS Scratch-PIN Verification (
                  {result.verification.next_actions.mas_sms_route.vendor})
                </p>
                <p className="mt-1 text-[11px] text-zinc-400">
                  {result.verification.next_actions.mas_sms_route.instruction}
                </p>
                {result.verification.next_actions.mas_sms_route.sms_uri ? (
                  <a
                    href={result.verification.next_actions.mas_sms_route.sms_uri}
                    className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    Open SMS to {result.verification.next_actions.mas_sms_route.shortcode}
                  </a>
                ) : (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {result.verification.next_actions.mas_sms_route.all_providers.map((p) => (
                      <a
                        key={p.shortcode}
                        href={`sms:${p.shortcode}`}
                        className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-200 hover:border-zinc-500"
                      >
                        {p.vendor}: {p.shortcode}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}

            {result.verification.next_actions.nafdac_report_packet && (
              <div className="rounded-lg border border-red-900/80 bg-zinc-950/90 p-3">
                <p className="text-xs font-semibold text-red-300">
                  Report Suspected Substandard / Falsified Pack to NAFDAC
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      copyReport(
                        `${result.verification.next_actions.nafdac_report_packet!.subject}\n\n${result.verification.next_actions.nafdac_report_packet!.body}`
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    {copiedReport ? "Copied Report!" : "Copy NAFDAC Report"}
                  </button>
                  <a
                    href={`mailto:${result.verification.next_actions.nafdac_report_packet.email_to}?subject=${encodeURIComponent(
                      result.verification.next_actions.nafdac_report_packet.subject
                    )}&body=${encodeURIComponent(
                      result.verification.next_actions.nafdac_report_packet.body
                    )}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-zinc-500"
                  >
                    <Mail className="h-3.5 w-3.5" />
                    Email sf.alert
                  </a>
                  <a
                    href={`tel:${result.verification.next_actions.nafdac_report_packet.phone_complaints}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-zinc-500"
                  >
                    <Phone className="h-3.5 w-3.5" />
                    {result.verification.next_actions.nafdac_report_packet.phone_complaints}
                  </a>
                  <a
                    href={result.verification.next_actions.nafdac_report_packet.med_safety_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-zinc-500"
                  >
                    Med Safety App
                  </a>
                </div>
              </div>
            )}

            <p className="text-[10px] leading-relaxed text-zinc-500">
              <strong className="text-zinc-400">
                PRASCOR {result.verification.next_actions.adr_sms_route.shortcode}:
              </strong>{" "}
              {result.verification.next_actions.adr_sms_route.instruction}
            </p>
          </div>
        </section>
      )}

      {/* Live Kwara 48h LGA Outbreak Radar Feed */}
      <section className="mb-4 rounded-xl border border-zinc-800 bg-[#141417] p-4">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-white">
              <Radio className="h-4 w-4 text-red-400" /> Live Kwara 48h LGA Outbreak Radar
            </h2>
            <p className="text-[11px] text-zinc-500">
              Real cross-device flagged batches (3 unique devices in 48h triggers LGA alert).
            </p>
          </div>
          <button
            type="button"
            disabled={radarLoading}
            onClick={() => void refreshRadarFeed()}
            className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-300 hover:border-zinc-500 disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${radarLoading ? "animate-spin" : ""}`} /> Refresh
          </button>
        </div>

        {!radarFeed || radarFeed.items.length === 0 ? (
          <p className="rounded-lg border border-dashed border-zinc-800 py-4 text-center text-xs text-zinc-500">
            No active 48h batch sightings yet. Tap &ldquo;Radar Batch Test&rdquo; on 3 phones to
            trigger a live Kwara LGA cluster.
          </p>
        ) : (
          <ul className="space-y-2">
            {radarFeed.items.slice(0, 6).map((item) => (
              <li
                key={item.key}
                className={`flex items-center justify-between gap-3 rounded-lg border p-2.5 text-xs ${
                  item.cluster_active
                    ? "border-red-800/80 bg-red-950/40"
                    : "border-zinc-800 bg-zinc-950"
                }`}
              >
                <div className="min-w-0">
                  <p className="truncate font-medium text-zinc-100">
                    {item.lga} LGA • Batch {item.batch}
                  </p>
                  <p className="truncate text-[11px] text-zinc-400">
                    {item.product}
                    {item.wards.length > 0 ? ` • Wards: ${item.wards.join(", ")}` : ""}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded px-2 py-0.5 text-[10px] font-bold ${
                    item.cluster_active
                      ? "bg-red-600 text-white"
                      : "bg-zinc-800 text-zinc-200"
                  }`}
                >
                  {item.unique_sightings_48h}/{item.threshold}{" "}
                  {item.cluster_active ? "CLUSTER" : "devices"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Recent Scans / Pharmacy Intake Log (CSV Export) */}
      <section className="rounded-xl border border-zinc-800 bg-[#141417] p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-white">Pharmacy / Personal Scan Log</h2>
            <p className="text-[11px] text-zinc-500">
              Saved on this device ({logs.length}). Export CSV for pharmacy carton audits.
            </p>
          </div>
          {logs.length > 0 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-300 hover:border-zinc-500"
              >
                <Download className="h-3 w-3" /> CSV
              </button>
              <button
                type="button"
                onClick={handleClearLogs}
                className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-400 hover:border-red-700 hover:text-red-300"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          )}
        </div>

        {logs.length === 0 ? (
          <p className="rounded-lg border border-dashed border-zinc-800 py-5 text-center text-xs text-zinc-500">
            No scans yet. Load an official NAFDAC photo or run a verified 2026 scenario above.
          </p>
        ) : (
          <ul className="max-h-64 space-y-2 overflow-y-auto pr-1">
            {logs.map((item) => (
              <li
                key={item.scan_id}
                className="flex items-start justify-between gap-3 rounded-lg border border-zinc-800 bg-zinc-950 p-2.5 text-xs"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium text-zinc-100">{item.product_name}</p>
                  <p className="text-[11px] text-zinc-500">
                    {item.nafdac_reg_no || "No NRN"} • Batch {item.batch_no || "N/A"} • {item.lga}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                    item.verdict === "STOP_DO_NOT_TAKE"
                      ? "bg-red-950 text-red-300"
                      : item.verdict === "CAUTION_CHECK_FURTHER"
                        ? "bg-amber-950 text-amber-300"
                        : "bg-zinc-800 text-zinc-300"
                  }`}
                >
                  {item.top_flag || item.verdict.replace(/_/g, " ")}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <footer className="mt-6 text-center text-[10px] leading-relaxed text-zinc-600">
        Verified Dataset {catalog.dataset_version} ({catalog.counts.nafdac_alerts} 2026 NAFDAC
        alerts, {catalog.counts.blacklisted_manufacturers} blacklisted companies,{" "}
        {catalog.counts.greenbook_records} verified Greenbook NRNs). Komb never claims chemical
        authenticity from a photo.
      </footer>
    </main>
  );
}
