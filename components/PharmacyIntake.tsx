"use client";

import Link from "next/link";
import { useState } from "react";
import {
  AlertTriangle,
  Download,
  FileSpreadsheet,
  Loader2,
  PackageCheck,
  Plus,
  Printer,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { readJsonSafely } from "@/lib/scan-errors";
import type { VerdictLevel } from "@/lib/schemas";
import { verdictPalette } from "@/lib/verdict-ui";

interface IntakeDraftRow {
  id: number;
  product_name: string;
  nafdac_reg_no: string;
  batch_no: string;
  exp_date: string;
  stated_manufacturer: string;
  quantity: number;
}

interface BatchScreenResult {
  batch_id: string;
  checked_at: string;
  lga: string;
  supplier: string | null;
  elapsed_ms: number;
  summary: {
    total: number;
    quarantine: number;
    inspect: number;
    no_warning: number;
    incomplete: number;
  };
  results: Array<{
    row_index: number;
    quantity: number;
    product_name: string;
    nafdac_reg_no: string | null;
    batch_no: string | null;
    exp_date: string | null;
    stated_manufacturer: string | null;
    verdict: VerdictLevel;
    headline: string;
    top_finding_code: string | null;
    top_finding_title: string | null;
    greenbook_match: boolean | null;
    official_owner: string | null;
  }>;
}

let rowSeq = 1;
function makeRow(partial?: Partial<Omit<IntakeDraftRow, "id">>): IntakeDraftRow {
  rowSeq += 1;
  return {
    id: rowSeq,
    product_name: partial?.product_name ?? "",
    nafdac_reg_no: partial?.nafdac_reg_no ?? "",
    batch_no: partial?.batch_no ?? "",
    exp_date: partial?.exp_date ?? "",
    stated_manufacturer: partial?.stated_manufacturer ?? "",
    quantity: partial?.quantity ?? 1,
  };
}

function csvEscape(val: string | number | boolean | null | undefined): string {
  let s = val == null ? "" : String(val);
  if (typeof val === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function parseManifestCsv(text: string): IntakeDraftRow[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];
  const start = /product|nafdac|batch/i.test(lines[0]) ? 1 : 0;
  const rows: IntakeDraftRow[] = [];
  for (let i = start; i < lines.length && rows.length < 100; i++) {
    const cols = lines[i].split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
    if (cols.every((c) => !c)) continue;
    const qty = Number(cols[5]);
    rows.push(
      makeRow({
        product_name: cols[0] ?? "",
        nafdac_reg_no: cols[1] ?? "",
        batch_no: cols[2] ?? "",
        exp_date: cols[3] ?? "",
        stated_manufacturer: cols[4] ?? "",
        quantity: Number.isFinite(qty) && qty >= 1 ? Math.round(qty) : 1,
      })
    );
  }
  return rows;
}

export function PharmacyIntake({ kwaraLgas }: { kwaraLgas: string[] }) {
  const [lga, setLga] = useState(kwaraLgas[0] || "Ilorin South");
  const [supplier, setSupplier] = useState("");
  const [rows, setRows] = useState<IntakeDraftRow[]>([makeRow()]);
  const [csvText, setCsvText] = useState("");
  const [showCsvImport, setShowCsvImport] = useState(false);
  const [screening, setScreening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<BatchScreenResult | null>(null);
  const [verdictFilter, setVerdictFilter] = useState<"ALL" | VerdictLevel>("ALL");

  function updateRow(id: number, patch: Partial<Omit<IntakeDraftRow, "id">>) {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }

  function removeRow(id: number) {
    setRows((prev) => (prev.length <= 1 ? [makeRow()] : prev.filter((r) => r.id !== id)));
  }

  function handleImportCsv() {
    const parsed = parseManifestCsv(csvText);
    if (parsed.length === 0) {
      setError("Paste at least one CSV line: product_name, nafdac_reg_no, batch_no, exp_date, manufacturer, qty");
      return;
    }
    setError(null);
    setRows(parsed);
    setCsvText("");
    setShowCsvImport(false);
  }

  async function handleCsvFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    const text = await file.text();
    const parsed = parseManifestCsv(text);
    if (parsed.length === 0) {
      setError("That CSV file contained no readable stock rows.");
      return;
    }
    setError(null);
    setRows(parsed);
    setShowCsvImport(false);
  }

  async function handleRunBatch(e: React.FormEvent) {
    e.preventDefault();
    const nonEmpty = rows.filter(
      (r) => r.product_name.trim() || r.nafdac_reg_no.trim() || r.batch_no.trim() || r.stated_manufacturer.trim()
    );
    if (nonEmpty.length === 0) {
      setError("Enter at least one carton's details before screening.");
      return;
    }
    setScreening(true);
    setError(null);
    try {
      const res = await fetch("/api/pharmacy/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lga,
          supplier: supplier.trim() || undefined,
          items: nonEmpty.map((r) => ({
            product_name: r.product_name.trim() || null,
            nafdac_reg_no: r.nafdac_reg_no.trim() || null,
            batch_no: r.batch_no.trim() || null,
            exp_date: r.exp_date.trim() || null,
            stated_manufacturer: r.stated_manufacturer.trim() || null,
            quantity: r.quantity,
          })),
        }),
      });
      const data = (await readJsonSafely(res)) as (BatchScreenResult & { message?: string }) | undefined;
      if (!res.ok || !data?.batch_id) {
        setError(data?.message || "Could not complete stock batch screening.");
        return;
      }
      setReport(data);
      setVerdictFilter("ALL");
    } catch {
      setError("Network error while screening delivery batch.");
    } finally {
      setScreening(false);
    }
  }

  function handleExportCsv() {
    if (!report) return;
    const headers = [
      "batch_id",
      "row",
      "supplier",
      "lga",
      "product_name",
      "nafdac_reg_no",
      "batch_no",
      "exp_date",
      "manufacturer",
      "qty",
      "verdict",
      "top_finding",
      "official_owner",
    ];
    const body = report.results.map((r) =>
      [
        report.batch_id,
        r.row_index,
        report.supplier || "",
        report.lga,
        r.product_name,
        r.nafdac_reg_no || "",
        r.batch_no || "",
        r.exp_date || "",
        r.stated_manufacturer || "",
        r.quantity,
        r.verdict,
        r.top_finding_title || "",
        r.official_owner || "",
      ]
        .map(csvEscape)
        .join(",")
    );
    const blob = new Blob([[headers.join(","), ...body].join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `komb-stock-intake-${report.batch_id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const visibleResults = report
    ? verdictFilter === "ALL"
      ? report.results
      : report.results.filter((r) => r.verdict === verdictFilter)
    : [];

  const inputClass =
    "komb-field w-full px-3.5 py-2.5 text-xs placeholder:text-ink-3 outline-none";

  return (
    <div className="komb-grade flex min-h-dvh flex-col text-ink">
      <AppHeader />

      <section className="komb-page-band w-full px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="font-mono-tabular text-[11px] font-medium tracking-[0.16em] text-brand uppercase">
              02 / Wholesale &amp; Retail Stock Intake
            </p>
            <h1 className="mt-2 text-[clamp(28px,3.4vw,42px)] font-semibold leading-[1.06] tracking-[-0.035em] text-ink">
              Screen incoming stock before you{" "}
              <span className="font-editorial font-normal italic text-brand">pay.</span>
            </h1>
            <p className="mt-2 max-w-2xl text-xs leading-relaxed text-ink-2 sm:text-sm">
              Check up to 100 cartons at once against NAFDAC alerts, blacklisted makers, Greenbook records, GS1
              barcodes, and expiry dates.
            </p>
          </div>
          <div className="komb-no-print flex shrink-0 flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowCsvImport((v) => !v)}
              className="komb-surface komb-surface-interactive inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-full px-4 text-xs font-semibold text-ink"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-brand" strokeWidth={1.6} />
              {showCsvImport ? "Hide CSV import" : "Import CSV manifest"}
            </button>
            <button
              type="button"
              onClick={() => setRows((prev) => [...prev, makeRow()].slice(0, 100))}
              className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-full bg-brand-fill px-4 text-xs font-semibold text-on-fill shadow-float transition-colors hover:bg-brand-fill-hover"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
              Add carton row
            </button>
          </div>
        </div>
      </section>

      <main className="w-full flex-1 space-y-6 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
        {showCsvImport && (
          <section className="komb-no-print komb-surface p-5 motion-safe:animate-tab">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-ink">
                Paste CSV rows or upload a manifest (product, nafdac_reg_no, batch_no, exp_date, manufacturer, qty)
              </p>
              <label className="komb-inset inline-flex h-8 cursor-pointer items-center gap-1.5 px-3 text-xs font-semibold text-brand transition-colors hover:bg-brand-tint">
                Upload .csv file
                <input type="file" accept=".csv,text/csv,text/plain" onChange={handleCsvFile} className="hidden" />
              </label>
            </div>
            <textarea
              data-testid="csv-manifest-input"
              rows={4}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder={"Emzor Paracetamol 500mg, 04-0411, EM2601, 2028-06, Emzor Pharmaceutical Industries Ltd, 20\nAugmentin 625mg Tablets, 04-1928, AC3N, 2027-04, GlaxoSmithKline, 10"}
              className="komb-field font-mono-tabular mt-3 w-full p-3.5 text-xs placeholder:text-ink-3 outline-none"
            />
            <div className="mt-3 flex justify-end">
              <button
                type="button"
                data-testid="load-csv-rows-btn"
                onClick={handleImportCsv}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brand-fill px-5 text-xs font-semibold text-on-fill shadow-float hover:bg-brand-fill-hover"
              >
                Load into intake table
              </button>
            </div>
          </section>
        )}

        <form onSubmit={handleRunBatch} className="komb-no-print komb-slab space-y-4 p-5 sm:p-6">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="intake-lga" className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-3">
                Receiving Kwara LGA
              </label>
              <select
                id="intake-lga"
                value={lga}
                onChange={(e) => setLga(e.target.value)}
                className={inputClass}
              >
                {kwaraLgas.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="intake-supplier" className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-3">
                Distributor / Invoice Reference (optional)
              </label>
              <input
                id="intake-supplier"
                value={supplier}
                onChange={(e) => setSupplier(e.target.value)}
                placeholder="e.g. Ilorin Central Wholesale, Invoice #INV-204"
                className={inputClass}
              />
            </div>
          </div>

          <div className="space-y-2.5 pt-1">
            {rows.map((row, idx) => (
              <div
                key={row.id}
                data-testid="intake-draft-row"
                className="komb-inset grid grid-cols-1 gap-2 p-2.5 sm:grid-cols-[minmax(0,2.6fr)_minmax(0,1.4fr)_minmax(0,1.3fr)_minmax(0,1.4fr)_minmax(0,2.2fr)_minmax(96px,1.1fr)]"
              >
                <input
                  value={row.product_name}
                  onChange={(e) => updateRow(row.id, { product_name: e.target.value })}
                  placeholder={`#${idx + 1} Product or medicine name`}
                  aria-label={`Row ${idx + 1} medicine name`}
                  className={inputClass}
                />
                <input
                  value={row.nafdac_reg_no}
                  onChange={(e) => updateRow(row.id, { nafdac_reg_no: e.target.value })}
                  placeholder="NAFDAC no"
                  aria-label={`Row ${idx + 1} NAFDAC reg no`}
                  className={`font-mono-tabular ${inputClass}`}
                />
                <input
                  value={row.batch_no}
                  onChange={(e) => updateRow(row.id, { batch_no: e.target.value })}
                  placeholder="Batch no"
                  aria-label={`Row ${idx + 1} batch no`}
                  className={`font-mono-tabular ${inputClass}`}
                />
                <input
                  value={row.exp_date}
                  onChange={(e) => updateRow(row.id, { exp_date: e.target.value })}
                  placeholder="Expiry (2028-06)"
                  aria-label={`Row ${idx + 1} expiry`}
                  className={`font-mono-tabular ${inputClass}`}
                />
                <input
                  value={row.stated_manufacturer}
                  onChange={(e) => updateRow(row.id, { stated_manufacturer: e.target.value })}
                  placeholder="Manufacturer"
                  aria-label={`Row ${idx + 1} manufacturer`}
                  className={inputClass}
                />
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={1}
                    max={100000}
                    value={row.quantity}
                    onChange={(e) => updateRow(row.id, { quantity: Math.max(1, Number(e.target.value) || 1) })}
                    aria-label={`Row ${idx + 1} quantity`}
                    className={`font-mono-tabular min-w-[54px] text-center ${inputClass}`}
                  />
                  <button
                    type="button"
                    onClick={() => removeRow(row.id)}
                    aria-label={`Remove row ${idx + 1}`}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-card text-ink-3 shadow-float transition-colors hover:text-stop"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {error && <p className="text-xs font-medium text-stop">{error}</p>}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <span className="font-mono-tabular text-xs text-ink-3">
              {rows.length} {rows.length === 1 ? "line" : "lines"} ready · max 100 per delivery
            </span>
            <button
              type="submit"
              data-testid="run-batch-screen-btn"
              disabled={screening}
              className="inline-flex h-11 items-center gap-2 rounded-full bg-brand-fill px-6 text-xs font-semibold text-on-fill shadow-float transition-colors hover:bg-brand-fill-hover disabled:opacity-50"
            >
              {screening ? <Loader2 className="h-4 w-4 animate-spin" /> : <PackageCheck className="h-4 w-4" strokeWidth={1.6} />}
              Screen delivery batch
            </button>
          </div>
        </form>

        {report && (
          <section data-testid="batch-report" className="space-y-5 motion-safe:animate-rise">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-mono-tabular text-xs font-semibold text-brand">
                  {report.batch_id} · {report.elapsed_ms}ms
                </p>
                <p className="text-xs text-ink-2">
                  {report.supplier ? `${report.supplier} · ` : ""}
                  {report.lga} LGA · {new Date(report.checked_at).toLocaleString()}
                </p>
              </div>
              <div className="komb-no-print flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="komb-surface komb-surface-interactive inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold text-ink"
                >
                  <Download className="h-3.5 w-3.5 text-brand" strokeWidth={1.6} />
                  Export CSV
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="komb-surface komb-surface-interactive inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold text-ink"
                >
                  <Printer className="h-3.5 w-3.5 text-brand" strokeWidth={1.6} />
                  Print slip
                </button>
              </div>
            </div>

            <div className="komb-slab grid grid-cols-2 divide-y divide-line sm:grid-cols-4 sm:divide-x sm:divide-y-0">
              <button
                type="button"
                onClick={() => setVerdictFilter("ALL")}
                className={`p-5 text-left transition-colors ${
                  verdictFilter === "ALL" ? "bg-brand-tint/45" : "hover:bg-raised/40"
                }`}
              >
                <p className="text-xs font-medium text-ink-3">Total lines</p>
                <p className="font-mono-tabular mt-2 text-3xl font-semibold tracking-[-0.03em] text-ink">
                  {report.summary.total}
                </p>
              </button>
              <button
                type="button"
                onClick={() => setVerdictFilter("STOP_DO_NOT_TAKE")}
                className={`p-5 text-left transition-colors ${
                  verdictFilter === "STOP_DO_NOT_TAKE" ? "bg-stop-tint" : "hover:bg-stop-tint/40"
                }`}
              >
                <p className="flex items-center gap-1.5 text-xs font-medium text-stop">
                  <ShieldAlert className="h-3.5 w-3.5" strokeWidth={1.6} />
                  Quarantine (Stop)
                </p>
                <p data-testid="batch-quarantine-count" className="font-mono-tabular mt-2 text-3xl font-semibold tracking-[-0.03em] text-stop">
                  {report.summary.quarantine}
                </p>
              </button>
              <button
                type="button"
                onClick={() => setVerdictFilter("CAUTION_CHECK_FURTHER")}
                className={`p-5 text-left transition-colors ${
                  verdictFilter === "CAUTION_CHECK_FURTHER" ? "bg-caution-tint" : "hover:bg-caution-tint/40"
                }`}
              >
                <p className="flex items-center gap-1.5 text-xs font-medium text-caution">
                  <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.6} />
                  Inspect (Pause)
                </p>
                <p className="font-mono-tabular mt-2 text-3xl font-semibold tracking-[-0.03em] text-caution">
                  {report.summary.inspect}
                </p>
              </button>
              <button
                type="button"
                onClick={() => setVerdictFilter("NO_ALERT_VERIFY_MAS")}
                className={`p-5 text-left transition-colors ${
                  verdictFilter === "NO_ALERT_VERIFY_MAS" ? "bg-safe-tint" : "hover:bg-safe-tint/40"
                }`}
              >
                <p className="flex items-center gap-1.5 text-xs font-medium text-safe">
                  <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.6} />
                  No warning on file
                </p>
                <p data-testid="batch-clear-count" className="font-mono-tabular mt-2 text-3xl font-semibold tracking-[-0.03em] text-safe">
                  {report.summary.no_warning}
                </p>
              </button>
            </div>

            <div className="komb-slab overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-raised/55 text-[11px] uppercase tracking-[0.06em] text-ink-3">
                  <tr>
                    <th className="px-4 py-3.5 font-semibold">#</th>
                    <th className="px-4 py-3.5 font-semibold">Product</th>
                    <th className="px-4 py-3.5 font-semibold">NAFDAC / Batch</th>
                    <th className="px-4 py-3.5 font-semibold">Qty</th>
                    <th className="px-4 py-3.5 font-semibold">Verdict</th>
                    <th className="px-4 py-3.5 font-semibold">Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {visibleResults.map((r) => {
                    const p = verdictPalette(r.verdict);
                    return (
                      <tr key={r.row_index} data-testid="batch-result-row" data-verdict={r.verdict} className="transition-colors hover:bg-raised/30">
                        <td className="font-mono-tabular px-4 py-3.5 text-ink-3">{r.row_index}</td>
                        <td className="px-4 py-3.5">
                          <p className="font-semibold text-ink">{r.product_name}</p>
                          <p className="text-[11px] text-ink-3">{r.stated_manufacturer || "No maker"}</p>
                        </td>
                        <td className="font-mono-tabular px-4 py-3.5 text-ink-2">
                          <p>{r.nafdac_reg_no || "No NRN"}</p>
                          <p className="text-[11px] text-ink-3">
                            {r.batch_no || "No batch"}
                            {r.exp_date ? ` · Exp ${r.exp_date}` : ""}
                          </p>
                        </td>
                        <td className="font-mono-tabular px-4 py-3.5 text-ink">{r.quantity}</td>
                        <td className="px-4 py-3.5">
                          <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-[10.5px] font-semibold ${p.badge}`}>
                            <p.Icon className="h-3 w-3" strokeWidth={1.6} />
                            {p.label}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-ink-2">
                          <p>{r.top_finding_title || r.headline}</p>
                          {r.nafdac_reg_no && (
                            <Link
                              href={`/scan?nrn=${encodeURIComponent(r.nafdac_reg_no)}&name=${encodeURIComponent(r.product_name)}`}
                              className="komb-no-print mt-1 inline-block text-[11px] font-semibold text-brand hover:underline"
                            >
                              Open full check
                            </Link>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
