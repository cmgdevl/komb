"use client";

import React, { useRef, useState } from "react";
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
import {
  addScanLog,
  clearScanLogs,
  getOrCreateDeviceId,
  refreshRadarFeed,
  useOnline,
  useRadarFeed,
  useScanLogs,
} from "@/lib/client-stores";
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

function verdictPalette(verdict: VerdictLevel) {
  switch (verdict) {
    case "STOP_DO_NOT_TAKE":
      return {
        card: "border-[#fecdca] bg-[#fef3f2]",
        stripe: "bg-[#b42318]",
        badge: "bg-[#b42318] text-white",
        heading: "text-[#912018]",
        label: "Stop: do not take",
        Icon: ShieldAlert,
      };
    case "CAUTION_CHECK_FURTHER":
      return {
        card: "border-[#fedf89] bg-[#fffaeb]",
        stripe: "bg-[#b54708]",
        badge: "bg-[#b54708] text-white",
        heading: "text-[#93370d]",
        label: "Pause: check closely",
        Icon: AlertTriangle,
      };
    case "INCOMPLETE_PHOTO":
      return {
        card: "border-[#bfdbfe] bg-[#eff6ff]",
        stripe: "bg-[#1d4ed8]",
        badge: "bg-[#1d4ed8] text-white",
        heading: "text-[#1e40af]",
        label: "Need back or side photo",
        Icon: ImagePlus,
      };
    default:
      return {
        card: "border-[#a7f3d0] bg-[#ecfdf5]",
        stripe: "bg-[#0f5d46]",
        badge: "bg-[#0f5d46] text-white",
        heading: "text-[#0b4a37]",
        label: "No warning on file",
        Icon: ShieldCheck,
      };
  }
}

function layerStatusStyle(status: LayerStatus) {
  if (status === "FAIL") {
    return { dot: "bg-[#b42318]", text: "text-[#b42318]", label: "Flagged", Icon: XCircle };
  }
  if (status === "WARN") {
    return { dot: "bg-[#b54708]", text: "text-[#b54708]", label: "Needs check", Icon: AlertTriangle };
  }
  if (status === "PASS") {
    return { dot: "bg-[#0f5d46]", text: "text-[#0f5d46]", label: "Clear", Icon: CheckCircle2 };
  }
  return { dot: "bg-[#6b727c]", text: "text-[#4b525b]", label: "Note", Icon: Clock };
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
  const isOnline = useOnline();
  const logs = useScanLogs();
  const { feed: radarFeed, loading: radarLoading } = useRadarFeed();
  const [loading, setLoading] = useState<boolean>(false);
  const [loadingSampleId, setLoadingSampleId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<ScanResponse | null>(null);
  const [showManual, setShowManual] = useState<boolean>(false);
  const [copiedReport, setCopiedReport] = useState<boolean>(false);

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
          device_id: getOrCreateDeviceId(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.message || `Request failed (${res.status})`);
        setLoading(false);
        return;
      }

      const scanRes = data as ScanResponse;
      setResult(scanRes);
      syncInlineEditor(scanRes);
      addScanLog(scanRes.record_for_client_log);
      void refreshRadarFeed();
    } catch {
      if (offlineFallback) {
        const localRes = offlineFallback();
        setResult(localRes);
        syncInlineEditor(localRes);
        addScanLog(localRes.record_for_client_log);
      } else {
        setErrorMsg(
          "Network unavailable. Camera OCR needs internet; use Manual entry or the offline-safe scenarios below."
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
      setErrorMsg(err instanceof Error ? err.message : "Could not process selected photo");
    }
  }

  async function handleLoadOfficialPhoto(sample: OfficialSamplePhoto) {
    setLoadingSampleId(sample.id);
    setErrorMsg(null);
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
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to load official sample photo");
    } finally {
      setLoadingSampleId(null);
    }
  }

  async function handleScanPhotos() {
    const selected = [frontPhoto, backPhoto].filter((p): p is CapturedPhoto => Boolean(p));
    if (selected.length === 0) {
      setErrorMsg("Capture at least one medicine pack photo first");
      return;
    }
    await callScanApi({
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
    try {
      await navigator.clipboard.writeText(text);
      setCopiedReport(true);
      setTimeout(() => setCopiedReport(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  }

  const vStyle = result ? verdictPalette(result.verification.verdict) : null;
  const VerdictIcon = vStyle?.Icon ?? ShieldCheck;
  const photoCount = (frontPhoto ? 1 : 0) + (backPhoto ? 1 : 0);
  const gbComp = result?.verification.greenbook_comparison;

  return (
    <div className="min-h-screen bg-[#f6f5f0] text-[#15181c]">
      {/* Clinical Top Bar */}
      <header className="border-b border-[#e2dfd6] bg-[#ffffff]">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0f5d46] text-white">
              <ShieldCheck className="h-4 w-4" strokeWidth={1.75} />
            </div>
            <div>
              <div className="flex items-baseline gap-2">
                <h1 className="text-base font-semibold tracking-tight text-[#15181c]">Komb</h1>
                <span className="font-mono-tabular text-xs text-[#6b727c]">
                  {catalog.sample_data ? "Sample data" : `NAFDAC ${catalog.dataset_version}`}
                </span>
              </div>
              <p className="text-xs text-[#4b525b]">
                Check any medicine pack before taking it
              </p>
            </div>
          </div>

          <span
            data-testid="online-status"
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium ${
              isOnline
                ? "border-[#e2dfd6] bg-[#f6f5f0] text-[#15181c]"
                : "border-[#fedf89] bg-[#fffaeb] text-[#93370d]"
            }`}
          >
            {isOnline ? (
              <Wifi className="h-3.5 w-3.5 text-[#0f5d46]" strokeWidth={1.5} />
            ) : (
              <WifiOff className="h-3.5 w-3.5 text-[#b54708]" strokeWidth={1.5} />
            )}
            <span>{isOnline ? "Online" : "Offline manual mode"}</span>
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
        {catalog.sample_data && (
          <div
            data-testid="sample-data-notice"
            className="mb-6 rounded-xl border border-[#e2dfd6] bg-[#f6f5f0] px-4 py-3 text-xs leading-relaxed text-[#4b525b]"
          >
            <span className="font-semibold text-[#15181c]">Sample data.</span> Every medicine,
            company, registration number, batch and alert here is fictional, copied from the
            patterns of real 2026 NAFDAC alerts. The NAFDAC reporting contacts and MAS shortcodes
            are real.
          </div>
        )}
        {!isOnline && (
          <div className="mb-6 rounded-xl border border-[#fedf89] bg-[#fffaeb] px-4 py-3 text-xs text-[#93370d]">
            You are offline. Typed-in checks against the alert list, blacklist, registry and label
            rules still work on this device. Photo reading and the Kwara LGA radar come back when
            you reconnect.
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
          {/* LEFT COLUMN (7 cols): Inspection Workbench & Human Verdict Slip */}
          <div className="space-y-6 lg:col-span-7">
            {/* Active Triage Verdict Slip (Positioned at Top When Ready so Answer is Immediate) */}
            {result && vStyle && (
              <section
                data-testid="verdict-slip"
                data-scan-id={result.scan_id}
                data-verdict={result.verification.verdict}
                data-mode={result.mode_used}
                data-cache-hit={String(Boolean(result.vision_cache_hit))}
                className={`overflow-hidden rounded-2xl border ${vStyle.card}`}
              >
                <div className={`h-1.5 w-full ${vStyle.stripe}`} />
                <div className="p-5">
                  {/* 1. Clear, Warm Human Decision */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <VerdictIcon
                        className={`mt-0.5 h-5 w-5 shrink-0 ${vStyle.heading}`}
                        strokeWidth={1.75}
                      />
                      <div>
                        <span
                          className={`inline-block rounded-md px-2 py-0.5 text-xs font-medium ${vStyle.badge}`}
                        >
                          {vStyle.label}
                        </span>
                        <h2
                          data-testid="verdict-headline"
                          className={`mt-2 text-base font-semibold leading-snug ${vStyle.heading}`}
                        >
                          {result.verification.headline}
                        </h2>
                        <p className="mt-1.5 text-xs leading-relaxed text-[#4b525b]">
                          {result.verification.next_step_summary}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono-tabular shrink-0 text-[11px] text-[#6b727c]">
                      {result.scan_id}
                    </span>
                  </div>

                  {/* 2. Live 2-Stage Split Proof (Efficiency & Architecture SEEN, Not Sold) */}
                  <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-[#e2dfd6] bg-[#ffffff] px-3.5 py-2.5 text-[11px] text-[#4b525b]">
                    <span className="font-medium text-[#15181c]">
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
                    <ArrowRight className="h-3.5 w-3.5 text-[#6b727c]" strokeWidth={1.5} />
                    <span className="font-medium text-[#15181c]">
                      2. 5 NAFDAC deterministic rules (
                      <span className="font-mono-tabular">{result.timings_ms.rules_ms}ms</span>)
                    </span>
                    {result.model_used && (
                      <span className="font-mono-tabular ml-auto text-[#6b727c]">
                        {result.model_used}
                      </span>
                    )}
                  </div>

                  {result.verification.verdict === "INCOMPLETE_PHOTO" && (
                    <button
                      type="button"
                      onClick={() => backInputRef.current?.click()}
                      className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[#1d4ed8] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1e40af]"
                    >
                      <ImagePlus className="h-4 w-4" strokeWidth={1.5} />
                      Add back or side photo
                    </button>
                  )}

                  {/* 3. Side-by-side registry comparator (cloned vs genuine owner) */}
                  {gbComp && (
                    <div
                      data-testid="greenbook-comparison"
                      data-match={String(gbComp.match)}
                      data-mismatch={gbComp.mismatch ?? ""}
                      className={`mt-4 rounded-xl border p-3.5 ${
                        gbComp.match
                          ? "border-[#a7f3d0] bg-[#ffffff]"
                          : gbComp.mismatch === "maker"
                            ? "border-[#fedf89] bg-[#ffffff]"
                            : "border-[#fecdca] bg-[#ffffff]"
                      }`}
                    >
                      <div className="mb-2.5 flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#15181c]">
                          Registry 3-way check ·{" "}
                          <span className="font-mono-tabular">{gbComp.reg_no}</span>
                        </span>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                            gbComp.match
                              ? "bg-[#ecfdf5] text-[#0f5d46]"
                              : gbComp.mismatch === "maker"
                                ? "bg-[#fffaeb] text-[#93370d]"
                                : "bg-[#fef3f2] text-[#b42318]"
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
                        <div className="rounded-lg border border-[#e2dfd6] bg-[#f6f5f0] p-2.5 text-xs">
                          <p className="text-[11px] text-[#6b727c]">Printed on this pack</p>
                          <p className="mt-1 font-medium text-[#15181c]">{gbComp.scanned_product}</p>
                          <p className="mt-0.5 text-[11px] text-[#4b525b]">
                            {gbComp.scanned_manufacturer}
                          </p>
                        </div>
                        <div
                          className={`rounded-lg border p-2.5 text-xs ${
                            gbComp.match
                              ? "border-[#a7f3d0] bg-[#ecfdf5]/50"
                              : gbComp.mismatch === "maker"
                                ? "border-[#fedf89] bg-[#fffaeb]/70"
                                : "border-[#fecdca] bg-[#fef3f2]/70"
                          }`}
                        >
                          <p className="text-[11px] text-[#6b727c]">
                            Registered owner in the {catalog.source_labels.registry}
                          </p>
                          <p className="mt-1 font-medium text-[#15181c]">
                            {gbComp.official_product}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#4b525b]">
                            {gbComp.official_manufacturer}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* 4. What Was Read, With 1-Tap Inline Correction + Instant Rule Re-Check */}
                  <div className="mt-4 rounded-xl border border-[#e2dfd6] bg-[#ffffff] p-3.5">
                    <div className="mb-2.5 flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#15181c]">
                        Read from packaging
                      </span>
                      <button
                        type="button"
                        onClick={() => setEditingRead((v) => !v)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0f5d46] hover:text-[#0b4a37]"
                      >
                        <Pencil className="h-3 w-3" strokeWidth={1.5} />
                        {editingRead ? "Cancel edit" : "Correct a misread digit"}
                      </button>
                    </div>

                    {!editingRead &&
                      result.extracted.low_confidence_fields &&
                      result.extracted.low_confidence_fields.length > 0 && (
                        <div className="mb-3 rounded-lg border border-[#fedf89] bg-[#fffaeb] px-3 py-2 text-[11px] text-[#93370d]">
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
                            className="rounded-lg border border-[#d6d2c7] bg-[#f6f5f0] px-2.5 py-1.5 text-xs text-[#15181c] outline-none focus:border-[#0f5d46] focus:bg-[#ffffff]"
                          />
                          <input
                            value={editNrn}
                            onChange={(e) => setEditNrn(e.target.value)}
                            placeholder="NAFDAC reg no"
                            className="font-mono-tabular rounded-lg border border-[#d6d2c7] bg-[#f6f5f0] px-2.5 py-1.5 text-xs text-[#15181c] outline-none focus:border-[#0f5d46] focus:bg-[#ffffff]"
                          />
                          <input
                            value={editBatch}
                            onChange={(e) => setEditBatch(e.target.value)}
                            placeholder="Batch no"
                            className="font-mono-tabular rounded-lg border border-[#d6d2c7] bg-[#f6f5f0] px-2.5 py-1.5 text-xs text-[#15181c] outline-none focus:border-[#0f5d46] focus:bg-[#ffffff]"
                          />
                          <input
                            value={editExp}
                            onChange={(e) => setEditExp(e.target.value)}
                            placeholder="Expiry (e.g. AUG 2027)"
                            className="font-mono-tabular rounded-lg border border-[#d6d2c7] bg-[#f6f5f0] px-2.5 py-1.5 text-xs text-[#15181c] outline-none focus:border-[#0f5d46] focus:bg-[#ffffff]"
                          />
                          <input
                            value={editMaker}
                            onChange={(e) => setEditMaker(e.target.value)}
                            placeholder="Manufacturer"
                            className="sm:col-span-2 rounded-lg border border-[#d6d2c7] bg-[#f6f5f0] px-2.5 py-1.5 text-xs text-[#15181c] outline-none focus:border-[#0f5d46] focus:bg-[#ffffff]"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={loading}
                          className="w-full rounded-lg bg-[#0f5d46] px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-[#0b4a37] disabled:opacity-50"
                        >
                          Re-check rules instantly (no extra AI call)
                        </button>
                      </form>
                    ) : (
                      <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-3">
                        <div className="col-span-2 sm:col-span-3">
                          <span className="text-[11px] text-[#6b727c]">Medicine</span>
                          <p className="font-medium text-[#15181c]">
                            {result.extracted.product_name || "Unreadable"}
                          </p>
                        </div>
                        <div>
                          <span className="text-[11px] text-[#6b727c]">NAFDAC reg no</span>
                          <p className="font-mono-tabular font-medium text-[#15181c]">
                            {result.extracted.nafdac_reg_no || "Not visible"}
                          </p>
                        </div>
                        <div>
                          <span className="text-[11px] text-[#6b727c]">Batch no</span>
                          <p className="font-mono-tabular font-medium text-[#15181c]">
                            {result.extracted.batch_no || "Not visible"}
                          </p>
                        </div>
                        <div>
                          <span className="text-[11px] text-[#6b727c]">Expiry</span>
                          <p className="font-mono-tabular font-medium text-[#15181c]">
                            {result.extracted.exp_date || "Unreadable"}
                          </p>
                        </div>
                        <div className="col-span-2 sm:col-span-3 border-t border-[#efede6] pt-2">
                          <span className="text-[11px] text-[#6b727c]">Stated manufacturer</span>
                          <p className="text-[#15181c]">
                            {result.extracted.stated_manufacturer || "Unreadable"}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 5. Plain-English Findings & 5-Layer Status Ledger */}
                  <div className="mt-4 rounded-xl border border-[#e2dfd6] bg-[#ffffff] p-3.5">
                    <p className="mb-2 text-xs font-medium text-[#15181c]">What we checked</p>
                    <div className="divide-y divide-[#efede6]">
                      {result.verification.layers_checked.map((layer) => {
                        const st = layerStatusStyle(layer.status);
                        return (
                          <div
                            key={layer.layer}
                            className="flex items-center justify-between py-2 text-xs"
                          >
                            <span className="text-[#15181c]">{layer.label}</span>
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
                        data-testid="finding"
                        data-code={f.code}
                        className="rounded-xl border border-[#e2dfd6] bg-[#ffffff] p-3.5 text-xs"
                      >
                        <p className="font-medium text-[#15181c]">{f.title}</p>
                        <p className="mt-1 leading-relaxed text-[#4b525b]">{f.detail}</p>
                        {f.source_url && (
                          <a
                            href={f.source_url}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-1.5 inline-block text-[11px] font-medium text-[#0f5d46] underline underline-offset-2 hover:text-[#0b4a37]"
                          >
                            {catalog.sample_data
                              ? "Real NAFDAC alert this sample copies"
                              : "Read official NAFDAC source"}
                          </a>
                        )}
                      </li>
                    ))}
                  </ul>

                  {/* 6. Warm, Direct Action Handoffs */}
                  <div className="mt-4 space-y-3 border-t border-[#e2dfd6] pt-4">
                    {result.verification.next_actions.mas_sms_route && (
                      <div className="rounded-xl border border-[#e2dfd6] bg-[#ffffff] p-3.5">
                        <p className="text-xs font-semibold text-[#15181c]">
                          Confirm this physical pack with MAS SMS (
                          {result.verification.next_actions.mas_sms_route.vendor})
                        </p>
                        <p className="mt-1 text-xs text-[#4b525b]">
                          {result.verification.next_actions.mas_sms_route.instruction}
                        </p>
                        {result.verification.next_actions.mas_sms_route.sms_uri ? (
                          <a
                            href={result.verification.next_actions.mas_sms_route.sms_uri}
                            className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#0f5d46] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#0b4a37]"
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
                                  className="font-mono-tabular rounded-lg border border-[#d6d2c7] bg-[#f6f5f0] px-2.5 py-1.5 text-xs text-[#15181c] transition-colors hover:border-[#0f5d46]"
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
                      <div className="rounded-xl border border-[#fecdca] bg-[#ffffff] p-3.5">
                        <p className="text-xs font-semibold text-[#912018]">
                          Send this pack report to NAFDAC
                        </p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              copyReport(
                                `${result.verification.next_actions.nafdac_report_packet!.subject}\n\n${result.verification.next_actions.nafdac_report_packet!.body}`
                              )
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#b42318] px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-[#912018]"
                          >
                            <FileText className="h-3.5 w-3.5" strokeWidth={1.5} />
                            {copiedReport ? "Report copied" : "Copy pre-filled report"}
                          </button>
                          <a
                            href={`mailto:${result.verification.next_actions.nafdac_report_packet.email_to}?subject=${encodeURIComponent(
                              result.verification.next_actions.nafdac_report_packet.subject
                            )}&body=${encodeURIComponent(
                              result.verification.next_actions.nafdac_report_packet.body
                            )}`}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#d6d2c7] bg-[#f6f5f0] px-3 py-2 text-xs font-medium text-[#15181c] transition-colors hover:border-[#15181c]"
                          >
                            <Mail className="h-3.5 w-3.5" strokeWidth={1.5} />
                            Email sf.alert
                          </a>
                          <a
                            href={`tel:${result.verification.next_actions.nafdac_report_packet.phone_complaints}`}
                            className="font-mono-tabular inline-flex items-center gap-1.5 rounded-lg border border-[#d6d2c7] bg-[#f6f5f0] px-3 py-2 text-xs font-medium text-[#15181c] transition-colors hover:border-[#15181c]"
                          >
                            <Phone className="h-3.5 w-3.5" strokeWidth={1.5} />
                            {result.verification.next_actions.nafdac_report_packet.phone_complaints}
                          </a>
                          <a
                            href={result.verification.next_actions.nafdac_report_packet.med_safety_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#d6d2c7] bg-[#f6f5f0] px-3 py-2 text-xs font-medium text-[#15181c] transition-colors hover:border-[#15181c]"
                          >
                            Med Safety portal
                          </a>
                        </div>
                      </div>
                    )}

                    <p className="text-[11px] leading-relaxed text-[#6b727c]">
                      <span className="font-medium text-[#4b525b]">
                        Already took a dose and feel unwell?
                      </span>{" "}
                      {result.verification.next_actions.adr_sms_route.instruction}
                    </p>
                  </div>
                </div>
              </section>
            )}

            {/* Error Banner */}
            {errorMsg && (
              <div
                data-testid="error-banner"
                className="rounded-xl border border-[#fecdca] bg-[#fef3f2] px-4 py-3 text-xs text-[#912018]"
              >
                {errorMsg}
              </div>
            )}

            {/* Location + 2-Photo Inspection Desk */}
            <section className="rounded-2xl border border-[#e2dfd6] bg-[#ffffff] p-5">
              <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[#4b525b]">
                    <MapPin className="h-3.5 w-3.5 text-[#6b727c]" strokeWidth={1.5} />
                    Kwara LGA
                  </label>
                  <select
                    data-testid="lga-select"
                    value={lga}
                    onChange={(e) => setLga(e.target.value)}
                    className="w-full rounded-lg border border-[#d6d2c7] bg-[#f6f5f0] px-3 py-2 text-sm text-[#15181c] outline-none transition-colors focus:border-[#0f5d46] focus:bg-[#ffffff]"
                  >
                    {catalog.kwara_lgas.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#4b525b]">
                    Ward or pharmacy area
                  </label>
                  <input
                    type="text"
                    placeholder="Tanke, Fate Road, Challenge"
                    value={ward}
                    onChange={(e) => setWard(e.target.value)}
                    className="w-full rounded-lg border border-[#d6d2c7] bg-[#f6f5f0] px-3 py-2 text-sm text-[#15181c] placeholder:text-[#6b727c] outline-none transition-colors focus:border-[#0f5d46] focus:bg-[#ffffff]"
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
                <h2 className="text-sm font-semibold text-[#15181c]">Snap front and back of pack</h2>
                <span className="font-mono-tabular text-xs text-[#6b727c]">
                  {photoCount}/2 loaded
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  {frontPhoto ? (
                    <div className="relative overflow-hidden rounded-xl border border-[#d6d2c7] bg-[#f6f5f0]">
                      <img
                        src={frontPhoto.previewUrl}
                        alt="Front label of medicine pack"
                        className="h-32 w-full object-cover"
                      />
                      <span className="font-mono-tabular absolute bottom-2 left-2 rounded bg-[#15181c]/80 px-2 py-0.5 text-[11px] font-medium text-white">
                        1 · Front
                      </span>
                      <button
                        type="button"
                        onClick={() => setFrontPhoto(null)}
                        className="absolute right-2 top-2 rounded-lg bg-[#15181c]/80 p-1 text-white transition-colors hover:bg-[#15181c]"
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
                      className="flex h-32 w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#c9c4b7] bg-[#f6f5f0] p-3 text-center transition-colors hover:border-[#0f5d46] hover:bg-[#efede6] disabled:opacity-50"
                    >
                      <Camera className="h-4 w-4 text-[#4b525b]" strokeWidth={1.5} />
                      <span className="text-xs font-medium text-[#15181c]">Front panel</span>
                      <span className="text-[11px] text-[#6b727c]">Brand and strength</span>
                    </button>
                  )}
                </div>

                <div>
                  {backPhoto ? (
                    <div className="relative overflow-hidden rounded-xl border border-[#d6d2c7] bg-[#f6f5f0]">
                      <img
                        src={backPhoto.previewUrl}
                        alt="Back or side label of medicine pack"
                        className="h-32 w-full object-cover"
                      />
                      <span className="font-mono-tabular absolute bottom-2 left-2 rounded bg-[#15181c]/80 px-2 py-0.5 text-[11px] font-medium text-white">
                        2 · Back / side
                      </span>
                      <button
                        type="button"
                        onClick={() => setBackPhoto(null)}
                        className="absolute right-2 top-2 rounded-lg bg-[#15181c]/80 p-1 text-white transition-colors hover:bg-[#15181c]"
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
                      className="flex h-32 w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#c9c4b7] bg-[#f6f5f0] p-3 text-center transition-colors hover:border-[#0f5d46] hover:bg-[#efede6] disabled:opacity-50"
                    >
                      <ImagePlus className="h-4 w-4 text-[#4b525b]" strokeWidth={1.5} />
                      <span className="text-xs font-medium text-[#15181c]">Back or side panel</span>
                      <span className="text-[11px] text-[#6b727c]">NRN, batch, expiry, MAS</span>
                    </button>
                  )}
                </div>
              </div>

              <button
                type="button"
                data-testid="scan-photos"
                disabled={loading || photoCount === 0 || !isOnline}
                onClick={handleScanPhotos}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-[#0f5d46] px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-[#0b4a37] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
                    Reading label and verifying 5 NAFDAC rules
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

              {/* Official 2026 NAFDAC & Emzor Evidence Photo Loader */}
              <div className="mt-6 border-t border-[#e2dfd6] pt-4">
                <div className="mb-2.5 flex items-baseline justify-between gap-2">
                  <h3 className="text-xs font-medium text-[#15181c]">
                    Try real 2026 NAFDAC and Emzor pack photos
                  </h3>
                  <span className="text-[11px] text-[#6b727c]">Runs live Vision OCR</span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {catalog.sample_photos.map((sample) => (
                    <button
                      key={sample.id}
                      data-testid={`sample-${sample.id}`}
                      type="button"
                      disabled={loading || loadingSampleId !== null}
                      onClick={() => handleLoadOfficialPhoto(sample)}
                      className="flex items-center gap-2.5 rounded-xl border border-[#e2dfd6] bg-[#f6f5f0] p-2 text-left transition-colors hover:border-[#0f5d46] hover:bg-[#ffffff] disabled:opacity-50"
                    >
                      <img
                        src={sample.front_url}
                        alt={sample.label}
                        className="h-11 w-11 shrink-0 rounded-lg border border-[#e2dfd6] object-cover"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-[#15181c]">
                          {loadingSampleId === sample.id ? "Loading photo..." : sample.label}
                        </p>
                        <p className="truncate text-[11px] text-[#4b525b]">{sample.subtitle}</p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Instant Deterministic Scenarios */}
              <div className="mt-5 border-t border-[#e2dfd6] pt-4">
                <div className="mb-2.5 flex items-baseline justify-between gap-2">
                  <h3 className="text-xs font-medium text-[#15181c]">
                    Instant rule-engine test cases
                  </h3>
                  <span className="text-[11px] text-[#6b727c]">Works offline</span>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {catalog.fixtures.map((f) => (
                    <button
                      key={f.id}
                      data-testid={`fixture-${f.id}`}
                      type="button"
                      disabled={loading}
                      onClick={() => handleFixture(f.id)}
                      className="rounded-lg border border-[#e2dfd6] bg-[#ffffff] px-3 py-2 text-left transition-colors hover:border-[#0f5d46] hover:bg-[#f6f5f0] disabled:opacity-50"
                    >
                      <p className="truncate text-xs font-medium text-[#15181c]">{f.label}</p>
                      <p className="truncate text-[11px] text-[#6b727c]">{f.subtitle}</p>
                    </button>
                  ))}
                </div>
              </div>

              {/* Manual Cut-Strip / Offline Drawer */}
              <div className="mt-5 border-t border-[#e2dfd6] pt-4">
                <button
                  type="button"
                  onClick={() => setShowManual((v) => !v)}
                  className="flex w-full items-center justify-between text-xs font-medium text-[#15181c] hover:text-[#0f5d46]"
                >
                  <span>Cut blister strip or offline? Enter pack details manually</span>
                  {showManual ? (
                    <ChevronUp className="h-4 w-4 text-[#6b727c]" strokeWidth={1.5} />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-[#6b727c]" strokeWidth={1.5} />
                  )}
                </button>

                {showManual && (
                  <form onSubmit={handleManualSubmit} className="mt-3 space-y-3">
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <input
                        value={manualName}
                        onChange={(e) => setManualName(e.target.value)}
                        placeholder="Product name"
                        className="rounded-lg border border-[#d6d2c7] bg-[#f6f5f0] px-3 py-2 text-xs text-[#15181c] placeholder:text-[#6b727c] outline-none focus:border-[#0f5d46] focus:bg-[#ffffff]"
                      />
                      <input
                        value={manualIngredient}
                        onChange={(e) => setManualIngredient(e.target.value)}
                        placeholder="Active ingredient"
                        className="rounded-lg border border-[#d6d2c7] bg-[#f6f5f0] px-3 py-2 text-xs text-[#15181c] placeholder:text-[#6b727c] outline-none focus:border-[#0f5d46] focus:bg-[#ffffff]"
                      />
                      <input
                        value={manualRegNo}
                        onChange={(e) => setManualRegNo(e.target.value)}
                        placeholder="NAFDAC reg no (e.g. C7-2041)"
                        className="font-mono-tabular rounded-lg border border-[#d6d2c7] bg-[#f6f5f0] px-3 py-2 text-xs text-[#15181c] placeholder:text-[#6b727c] outline-none focus:border-[#0f5d46] focus:bg-[#ffffff]"
                      />
                      <input
                        value={manualBatchNo}
                        onChange={(e) => setManualBatchNo(e.target.value)}
                        placeholder="Batch no (e.g. PQ600)"
                        className="font-mono-tabular rounded-lg border border-[#d6d2c7] bg-[#f6f5f0] px-3 py-2 text-xs text-[#15181c] placeholder:text-[#6b727c] outline-none focus:border-[#0f5d46] focus:bg-[#ffffff]"
                      />
                      <input
                        value={manualMaker}
                        onChange={(e) => setManualMaker(e.target.value)}
                        placeholder="Manufacturer or marketer"
                        className="rounded-lg border border-[#d6d2c7] bg-[#f6f5f0] px-3 py-2 text-xs text-[#15181c] placeholder:text-[#6b727c] outline-none focus:border-[#0f5d46] focus:bg-[#ffffff]"
                      />
                      <input
                        value={manualExp}
                        onChange={(e) => setManualExp(e.target.value)}
                        placeholder="Expiry (AUG 2027, 08/27, 2027-08)"
                        className="font-mono-tabular rounded-lg border border-[#d6d2c7] bg-[#f6f5f0] px-3 py-2 text-xs text-[#15181c] placeholder:text-[#6b727c] outline-none focus:border-[#0f5d46] focus:bg-[#ffffff]"
                      />
                      <select
                        value={manualHasAddress}
                        onChange={(e) =>
                          setManualHasAddress(e.target.value as "unknown" | "yes" | "no")
                        }
                        className="rounded-lg border border-[#d6d2c7] bg-[#f6f5f0] px-3 py-2 text-xs text-[#15181c]"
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
                        className="rounded-lg border border-[#d6d2c7] bg-[#f6f5f0] px-3 py-2 text-xs text-[#15181c]"
                      >
                        <option value="unknown">MAS scratch panel status</option>
                        <option value="yes">Silver scratch panel present</option>
                        <option value="no">No scratch panel</option>
                      </select>
                    </div>
                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full rounded-lg border border-[#15181c] bg-[#15181c] px-4 py-2.5 text-xs font-medium text-white transition-colors hover:bg-[#2c3138] disabled:opacity-50"
                    >
                      Check against NAFDAC rules
                    </button>
                  </form>
                )}
              </div>
            </section>
          </div>

          {/* RIGHT COLUMN (5 cols): Live Kwara 48h Outbreak Radar & Pharmacy Intake Ledger */}
          <aside className="space-y-6 lg:col-span-5">
            <section className="rounded-2xl border border-[#e2dfd6] bg-[#ffffff] p-5">
              <div className="mb-4 flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <Radio className="h-4 w-4 text-[#0f5d46]" strokeWidth={1.5} />
                    <h2 className="text-sm font-semibold text-[#15181c]">
                      Kwara 48h LGA outbreak radar
                    </h2>
                  </div>
                  <p className="mt-1 text-xs text-[#4b525b]">
                    Shared cross-device sightings · 3 unique phones trigger an LGA alert
                  </p>
                </div>
                <button
                  type="button"
                  disabled={radarLoading}
                  onClick={() => void refreshRadarFeed()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#d6d2c7] bg-[#f6f5f0] px-2.5 py-1.5 text-xs font-medium text-[#15181c] transition-colors hover:border-[#0f5d46] disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${radarLoading ? "animate-spin" : ""}`}
                    strokeWidth={1.5}
                  />
                  Refresh
                </button>
              </div>

              <div className="mb-4 grid grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-[#e2dfd6] bg-[#f6f5f0] p-3">
                  <p className="text-[11px] text-[#6b727c]">Active LGA clusters</p>
                  <p
                    data-testid="radar-active-clusters"
                    className="font-mono-tabular mt-1 text-xl font-semibold text-[#15181c]"
                  >
                    {radarFeed?.active_clusters ?? 0}
                  </p>
                </div>
                <div className="rounded-xl border border-[#e2dfd6] bg-[#f6f5f0] p-3">
                  <p className="text-[11px] text-[#6b727c]">Tracked batches (48h)</p>
                  <p className="font-mono-tabular mt-1 text-xl font-semibold text-[#15181c]">
                    {radarFeed?.total_tracked_batches ?? 0}
                  </p>
                </div>
              </div>

              {!radarFeed || radarFeed.items.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#d6d2c7] bg-[#f6f5f0] p-4 text-center text-xs text-[#6b727c]">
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
                        data-testid="radar-item"
                        data-batch={item.batch}
                        data-cluster={String(item.cluster_active)}
                        className={`rounded-xl border p-3 ${
                          item.cluster_active
                            ? "border-[#fecdca] bg-[#fef3f2]"
                            : "border-[#e2dfd6] bg-[#f6f5f0]"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-xs font-medium text-[#15181c]">
                              {item.lga} · Batch{" "}
                              <span className="font-mono-tabular">{item.batch}</span>
                            </p>
                            <p className="mt-0.5 truncate text-[11px] text-[#4b525b]">
                              {item.product}
                              {item.wards.length > 0 ? ` · ${item.wards.join(", ")}` : ""}
                            </p>
                          </div>
                          <span
                            className={`font-mono-tabular shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium ${
                              item.cluster_active
                                ? "bg-[#b42318] text-white"
                                : "border border-[#e2dfd6] bg-[#ffffff] text-[#15181c]"
                            }`}
                          >
                            {item.unique_sightings_48h}/{item.threshold}
                          </span>
                        </div>
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#e2dfd6]">
                          <div
                            className={`h-full rounded-full ${
                              item.cluster_active ? "bg-[#b42318]" : "bg-[#0f5d46]"
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {/* Pharmacy & Personal Intake Ledger */}
            <section className="rounded-2xl border border-[#e2dfd6] bg-[#ffffff] p-5">
              <div className="mb-4 flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#15181c]">Pharmacy intake ledger</h2>
                  <p className="mt-1 text-xs text-[#4b525b]">
                    <span data-testid="ledger-count" className="font-mono-tabular">
                      {logs.length}
                    </span>{" "}
                    checks saved on this
                    device
                  </p>
                </div>
                {logs.length > 0 && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleExportCsv}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#d6d2c7] bg-[#f6f5f0] px-2.5 py-1.5 text-xs font-medium text-[#15181c] transition-colors hover:border-[#0f5d46]"
                    >
                      <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
                      CSV
                    </button>
                    <button
                      type="button"
                      onClick={handleClearLogs}
                      className="inline-flex items-center rounded-lg border border-[#d6d2c7] bg-[#f6f5f0] p-1.5 text-[#6b727c] transition-colors hover:border-[#b42318] hover:text-[#b42318]"
                      aria-label="Clear scan log"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                    </button>
                  </div>
                )}
              </div>

              {logs.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#d6d2c7] bg-[#f6f5f0] p-4 text-center text-xs text-[#6b727c]">
                  No scans logged yet. Checked packs appear here for CSV carton audit export.
                </div>
              ) : (
                <ul className="max-h-80 divide-y divide-[#efede6] overflow-y-auto">
                  {logs.map((item) => (
                    <li
                      key={item.scan_id}
                      className="flex items-start justify-between gap-3 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-[#15181c]">{item.product_name}</p>
                        <p className="font-mono-tabular mt-0.5 text-[11px] text-[#6b727c]">
                          {item.nafdac_reg_no || "No NRN"} · {item.batch_no || "No batch"} ·{" "}
                          {item.lga}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium ${
                          item.verdict === "STOP_DO_NOT_TAKE"
                            ? "bg-[#fef3f2] text-[#b42318]"
                            : item.verdict === "CAUTION_CHECK_FURTHER"
                              ? "bg-[#fffaeb] text-[#b54708]"
                              : "bg-[#ecfdf5] text-[#0f5d46]"
                        }`}
                      >
                        {item.top_flag || item.verdict.replace(/_/g, " ")}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <footer className="rounded-xl border border-[#e2dfd6] bg-[#efede6] p-4 text-[11px] leading-relaxed text-[#4b525b]">
              <p className="font-medium text-[#15181c]">
                {catalog.sample_data ? "Sample dataset (fictional records)" : "Offline regulatory subset"}
              </p>
              <p className="font-mono-tabular mt-1">
                {catalog.counts.nafdac_alerts} alerts · {catalog.counts.blacklisted_manufacturers}{" "}
                blacklisted firms · {catalog.counts.greenbook_records} registry records ·{" "}
                {catalog.counts.mas_vendors} MAS shortcodes
              </p>
              <p className="mt-1.5 text-[#6b727c]">
                Komb checks packaging disclosures against safety alerts and registry records. It
                never certifies chemical authenticity from a photo.
              </p>
            </footer>
          </aside>
        </div>
      </main>
    </div>
  );
}
