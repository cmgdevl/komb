"use client";

import { useState } from "react";
import {
  Bot,
  Check,
  CheckCircle2,
  ExternalLink,
  Flag,
  KeyRound,
  Loader2,
  Pencil,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  X,
} from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import type { AgentRunRecord, QueuedAlert } from "@/lib/alert-watch";
import { refreshAgentActivity } from "@/lib/client-stores";
import type { ReportStatus, SafetyReportRow } from "@/lib/reports";
import { readJsonSafely } from "@/lib/scan-errors";

interface QueueSnapshot {
  pending: number;
  approved: number;
  rejected: number;
  not_medicine: number;
  last_run: AgentRunRecord | null;
  runs: AgentRunRecord[];
  items: QueuedAlert[];
}

type StatusFilter = "pending" | "approved" | "rejected" | "not_medicine" | "all";
type ConsoleTab = "alerts" | "reports" | "runs";

const STATUS_BADGES: Record<QueuedAlert["status"], string> = {
  pending: "bg-caution-tint text-caution",
  approved: "bg-safe-tint text-safe",
  rejected: "bg-stop-tint text-stop",
  not_medicine: "bg-raised text-ink-3",
};

const REPORT_BADGES: Record<ReportStatus, string> = {
  submitted: "bg-caution-tint text-caution",
  forwarded_to_nafdac: "bg-brand-tint text-brand",
  resolved: "bg-safe-tint text-safe",
  dismissed: "bg-raised text-ink-3",
};

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

function splitList(raw: string): string[] {
  return raw
    .split(/[,\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function clipText(raw: string | null | undefined, max = 140): { text: string; truncated: boolean } {
  const cleaned = (raw ?? "").replace(/\s+/g, " ").trim();
  if (cleaned.length <= max) return { text: cleaned, truncated: false };
  return { text: `${cleaned.slice(0, max).trimEnd()}...`, truncated: true };
}

export function ReviewConsole({
  databaseConfigured,
  authConfigured,
  initialQueue,
  initialReportsSummary,
}: {
  databaseConfigured: boolean;
  authConfigured: boolean;
  initialQueue: QueueSnapshot | null;
  initialReportsSummary: { total: number; open: number };
}) {
  const [queue, setQueue] = useState<QueueSnapshot | null>(initialQueue);
  const [reportsSummary, setReportsSummary] = useState(initialReportsSummary);
  const [reports, setReports] = useState<SafetyReportRow[]>([]);
  const [tab, setTab] = useState<ConsoleTab>("alerts");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("pending");

  const [tokenInput, setTokenInput] = useState("");
  const [activeToken, setActiveToken] = useState<string>("");
  const [authMessage, setAuthMessage] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [refreshing, setRefreshing] = useState(false);
  const [runningWatcher, setRunningWatcher] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editProduct, setEditProduct] = useState("");
  const [editMaker, setEditMaker] = useState("");
  const [editFabricated, setEditFabricated] = useState("");
  const [editCloned, setEditCloned] = useState("");
  const [editBatches, setEditBatches] = useState("");

  async function refreshQueue() {
    setRefreshing(true);
    try {
      const res = await fetch("/api/agent/alerts", { cache: "no-store" });
      const data = (await readJsonSafely(res)) as
        | (QueueSnapshot & { available?: boolean; reports_summary?: { total: number; open: number } })
        | undefined;
      if (data?.available) {
        setQueue({
          pending: data.pending,
          approved: data.approved,
          rejected: data.rejected,
          not_medicine: data.not_medicine,
          last_run: data.last_run,
          runs: data.runs ?? (data.last_run ? [data.last_run] : []),
          items: data.items,
        });
        if (data.reports_summary) setReportsSummary(data.reports_summary);
      }
      void refreshAgentActivity();
    } finally {
      setRefreshing(false);
    }
  }

  async function loadReports(bearer: string): Promise<boolean> {
    const res = await fetch("/api/reports", {
      cache: "no-store",
      headers: { Authorization: `Bearer ${bearer}` },
    });
    if (res.status === 401) return false;
    const data = (await readJsonSafely(res)) as
      | { reports?: SafetyReportRow[]; counts?: { total: number; open: number } }
      | undefined;
    if (res.ok && data) {
      setReports(data.reports ?? []);
      if (data.counts) setReportsSummary(data.counts);
      return true;
    }
    return false;
  }

  async function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    const candidate = tokenInput.trim();
    if (!candidate) return;
    setAuthMessage(null);
    setActionError(null);
    setRefreshing(true);
    try {
      const ok = await loadReports(candidate);
      if (!ok) {
        setAuthMessage("Token was rejected by the server. Check ALERT_AGENT_TOKEN.");
        return;
      }
      setActiveToken(candidate);
      setTokenInput("");
      setAuthMessage("Reviewer controls unlocked.");
    } finally {
      setRefreshing(false);
    }
  }

  async function handleRunWatcher() {
    if (!activeToken) return;
    setRunningWatcher(true);
    setActionError(null);
    setActionMessage(null);
    try {
      const res = await fetch("/api/agent/alerts/run", {
        method: "POST",
        headers: { Authorization: `Bearer ${activeToken}` },
      });
      const data = (await readJsonSafely(res)) as
        | { listed?: number; new_found?: number; queued?: Array<{ alert_id: string }>; errors?: string[]; error?: string }
        | undefined;
      if (!res.ok) {
        setActionError(data?.error || `Watcher run failed (HTTP ${res.status}).`);
        return;
      }
      const queuedIds = (data?.queued ?? []).map((q) => q.alert_id).join(", ");
      setActionMessage(
        `Watcher finished: ${data?.listed ?? 0} NAFDAC notices checked, ${data?.new_found ?? 0} new${queuedIds ? ` (queued: ${queuedIds})` : ""}.`
      );
      await refreshQueue();
    } finally {
      setRunningWatcher(false);
    }
  }

  function startEdit(item: QueuedAlert) {
    setEditingId(item.alert_id);
    setEditProduct(item.record.product_name);
    setEditMaker(item.record.stated_manufacturer);
    setEditFabricated(item.record.fabricated_reg_numbers.join(", "));
    setEditCloned(item.record.cloned_reg_numbers.join(", "));
    setEditBatches(item.record.affected_batches.join(", "));
  }

  async function handleDecision(
    alertId: string,
    decision: "approve" | "reject" | "pending",
    withOverrides = false
  ) {
    if (!activeToken) return;
    setBusyId(alertId);
    setActionError(null);
    setActionMessage(null);
    try {
      const payload: Record<string, unknown> = { alert_id: alertId, decision };
      if (withOverrides) {
        payload.overrides = {
          product_name: editProduct,
          stated_manufacturer: editMaker,
          fabricated_reg_numbers: splitList(editFabricated),
          cloned_reg_numbers: splitList(editCloned),
          affected_batches: splitList(editBatches),
        };
      }
      const res = await fetch("/api/agent/alerts/review", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${activeToken}`,
        },
        body: JSON.stringify(payload),
      });
      const data = (await readJsonSafely(res)) as { status?: string; error?: string } | undefined;
      if (!res.ok) {
        setActionError(data?.error || `Review update failed (HTTP ${res.status}).`);
        return;
      }
      setEditingId(null);
      setActionMessage(`Alert ${alertId} marked ${data?.status ?? decision}.`);
      await refreshQueue();
    } finally {
      setBusyId(null);
    }
  }

  async function handleReportStatus(reportId: string, status: ReportStatus) {
    if (!activeToken) return;
    setBusyId(reportId);
    setActionError(null);
    setActionMessage(null);
    try {
      const res = await fetch("/api/reports", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${activeToken}`,
        },
        body: JSON.stringify({ report_id: reportId, status }),
      });
      const data = (await readJsonSafely(res)) as { error?: string } | undefined;
      if (!res.ok) {
        setActionError(data?.error || "Could not update report status.");
        return;
      }
      setActionMessage(`Report ${reportId} updated to ${status.replace(/_/g, " ")}.`);
      await loadReports(activeToken);
    } finally {
      setBusyId(null);
    }
  }

  const items = queue?.items ?? [];
  const filteredItems = statusFilter === "all" ? items : items.filter((i) => i.status === statusFilter);
  const runs = queue?.runs ?? [];

  return (
    <div className="komb-grade flex min-h-dvh flex-col text-ink">
      <AppHeader />

      <section className="komb-page-band w-full px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="font-mono-tabular text-[11px] font-medium tracking-[0.16em] text-brand uppercase">
              05 / Human-in-the-Loop Governance
            </p>
            <h1 className="mt-2 text-[clamp(28px,3.4vw,42px)] font-semibold leading-[1.06] tracking-[-0.035em] text-ink">
              Alert &amp; safety{" "}
              <span className="font-editorial font-normal italic text-brand">review</span> console
            </h1>
            <p className="mt-2 max-w-2xl text-xs leading-relaxed text-ink-2 sm:text-sm">
              Verify NAFDAC notices parsed by the watcher agent before they go live, and triage community safety reports.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void refreshQueue()}
              className="komb-surface komb-surface-interactive inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-full px-4 text-xs font-semibold text-ink disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-brand ${refreshing ? "animate-spin" : ""}`} strokeWidth={1.6} />
              Refresh
            </button>
            {activeToken && (
              <button
                type="button"
                data-testid="run-watcher-btn"
                disabled={runningWatcher}
                onClick={() => void handleRunWatcher()}
                className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-full bg-brand-fill px-5 text-xs font-semibold text-on-fill shadow-float hover:bg-brand-fill-hover disabled:opacity-50"
              >
                {runningWatcher ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" strokeWidth={1.6} />}
                Check NAFDAC now
              </button>
            )}
          </div>
        </div>
      </section>

      <main className="w-full flex-1 space-y-6 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
        {!databaseConfigured ? (
          <div className="rounded-2xl bg-caution-tint p-5 text-xs text-caution">
            <p className="font-semibold">Database not configured</p>
            <p className="mt-1 text-ink-2">
              Set <code className="font-mono-tabular">DATABASE_URL</code> (and <code className="font-mono-tabular">ALERT_AGENT_TOKEN</code>) to enable the persistent NAFDAC alert watcher queue and community safety report storage.
            </p>
          </div>
        ) : (
          <>
            <section className="komb-slab p-4 sm:p-5">
              {activeToken ? (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-2 font-semibold text-safe">
                    <CheckCircle2 className="h-4 w-4" strokeWidth={1.6} />
                    Reviewer session active (actions enabled)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveToken("");
                      setReports([]);
                      setAuthMessage(null);
                    }}
                    className="komb-inset h-8 px-3 text-xs font-semibold text-ink-2 transition-colors hover:text-stop"
                  >
                    Lock session
                  </button>
                </div>
              ) : (
                <form onSubmit={handleUnlock} className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                  <div className="relative flex-1">
                    <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" strokeWidth={1.6} />
                    <input
                      data-testid="reviewer-token-input"
                      type="password"
                      value={tokenInput}
                      onChange={(e) => setTokenInput(e.target.value)}
                      placeholder={
                        authConfigured
                          ? "Enter ALERT_AGENT_TOKEN to approve alerts, run watcher, or triage reports"
                          : "ALERT_AGENT_TOKEN is not configured on this server"
                      }
                      disabled={!authConfigured}
                      className="komb-field w-full py-2.5 pl-10 pr-4 text-xs placeholder:text-ink-3 outline-none disabled:opacity-50"
                    />
                  </div>
                  <button
                    type="submit"
                    data-testid="reviewer-unlock-btn"
                    disabled={!authConfigured || refreshing || !tokenInput.trim()}
                    className="h-10 shrink-0 rounded-full bg-brand-fill px-5 text-xs font-semibold text-on-fill shadow-float hover:bg-brand-fill-hover disabled:opacity-45"
                  >
                    Unlock reviewer controls
                  </button>
                </form>
              )}
              {authMessage && <p className="mt-2.5 text-xs text-ink-2">{authMessage}</p>}
            </section>

            {actionMessage && (
              <p className="rounded-2xl bg-safe-tint px-4 py-3 text-xs font-medium text-safe">
                {actionMessage}
              </p>
            )}
            {actionError && (
              <p className="rounded-2xl bg-stop-tint px-4 py-3 text-xs font-medium text-stop">
                {actionError}
              </p>
            )}

            <section className="komb-slab grid grid-cols-2 divide-y divide-line sm:grid-cols-4 sm:divide-x sm:divide-y-0">
              <div className="p-5">
                <p className="font-mono-tabular text-[11px] uppercase tracking-[0.1em] text-ink-3">Pending review</p>
                <p data-testid="queue-pending-count" className="font-mono-tabular mt-2 text-3xl font-semibold tracking-[-0.03em] text-caution">
                  {queue?.pending ?? 0}
                </p>
              </div>
              <div className="p-5">
                <p className="font-mono-tabular text-[11px] uppercase tracking-[0.1em] text-ink-3">Approved (live)</p>
                <p className="font-mono-tabular mt-2 text-3xl font-semibold tracking-[-0.03em] text-safe">
                  {queue?.approved ?? 0}
                </p>
              </div>
              <div className="p-5">
                <p className="font-mono-tabular text-[11px] uppercase tracking-[0.1em] text-ink-3">Set aside / rejected</p>
                <p className="font-mono-tabular mt-2 text-3xl font-semibold tracking-[-0.03em] text-ink-2">
                  {(queue?.not_medicine ?? 0) + (queue?.rejected ?? 0)}
                </p>
              </div>
              <div className="p-5">
                <p className="font-mono-tabular text-[11px] uppercase tracking-[0.1em] text-ink-3">Open safety reports</p>
                <p className="font-mono-tabular mt-2 text-3xl font-semibold tracking-[-0.03em] text-ink">
                  {reportsSummary.open} <span className="text-lg font-normal text-ink-3">/ {reportsSummary.total}</span>
                </p>
              </div>
            </section>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="komb-segment">
                <button
                  type="button"
                  onClick={() => setTab("alerts")}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-all ${
                    tab === "alerts" ? "bg-card text-ink shadow-float" : "text-ink-2 hover:text-ink"
                  }`}
                >
                  <ShieldAlert className={`h-3.5 w-3.5 ${tab === "alerts" ? "text-brand" : ""}`} strokeWidth={1.6} />
                  NAFDAC alert queue ({items.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTab("reports")}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-all ${
                    tab === "reports" ? "bg-card text-ink shadow-float" : "text-ink-2 hover:text-ink"
                  }`}
                >
                  <Flag className={`h-3.5 w-3.5 ${tab === "reports" ? "text-brand" : ""}`} strokeWidth={1.6} />
                  Safety reports ({reportsSummary.total})
                </button>
                <button
                  type="button"
                  onClick={() => setTab("runs")}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-all ${
                    tab === "runs" ? "bg-card text-ink shadow-float" : "text-ink-2 hover:text-ink"
                  }`}
                >
                  <Bot className={`h-3.5 w-3.5 ${tab === "runs" ? "text-brand" : ""}`} strokeWidth={1.6} />
                  Watcher runs ({runs.length})
                </button>
              </div>

              {tab === "alerts" && (
                <div className="komb-segment">
                  {(["pending", "approved", "rejected", "not_medicine", "all"] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStatusFilter(st)}
                      className={`h-8 rounded-xl px-3 text-xs font-medium capitalize transition-all ${
                        statusFilter === st ? "bg-card text-ink shadow-float" : "text-ink-2 hover:text-ink"
                      }`}
                    >
                      {st.replace("_", " ")}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {tab === "alerts" && (
              <section key="alerts" className="space-y-4 motion-safe:animate-tab">
                {filteredItems.length === 0 ? (
                  <p className="komb-inset p-8 text-center text-xs text-ink-3">
                    No alerts in &ldquo;{statusFilter.replace("_", " ")}&rdquo;.
                  </p>
                ) : (
                  <div className="space-y-4">
                    {filteredItems.map((item) => {
                      const isEditing = editingId === item.alert_id;
                      const isBusy = busyId === item.alert_id;
                      const isExpanded = expandedId === item.alert_id;
                      const clippedTitle = clipText(item.record.product_name, 100);
                      const clippedMaker = clipText(item.record.stated_manufacturer, 120);
                      const clippedIngredient = clipText(item.record.active_ingredient, 80);
                      const hasOverflow = clippedTitle.truncated || clippedMaker.truncated || clippedIngredient.truncated;
                      return (
                        <article
                          key={item.alert_id}
                          data-testid="queued-alert-card"
                          className="komb-surface p-5 sm:p-6"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold ${STATUS_BADGES[item.status]}`}>
                                  {item.status.replace("_", " ")}
                                </span>
                                <span className="font-mono-tabular text-xs font-semibold text-ink">
                                  {item.alert_id}
                                </span>
                                <span className="font-mono-tabular text-[11px] text-ink-3">
                                  {item.model} · found {formatDate(item.found_at)}
                                </span>
                              </div>
                              <h2 className="mt-2.5 text-base font-semibold tracking-[-0.015em] text-ink">
                                {isExpanded ? item.record.product_name : clippedTitle.text}
                              </h2>
                              <p className="mt-1 text-xs leading-relaxed text-ink-2">
                                {isExpanded ? item.record.active_ingredient : clippedIngredient.text} · Maker:{" "}
                                {isExpanded ? item.record.stated_manufacturer : clippedMaker.text}
                              </p>
                              {hasOverflow && (
                                <button
                                  type="button"
                                  onClick={() => setExpandedId(isExpanded ? null : item.alert_id)}
                                  className="mt-1.5 text-[11px] font-semibold text-brand hover:underline"
                                >
                                  {isExpanded ? "Show less" : "Show full extracted text"}
                                </button>
                              )}
                            </div>
                            <a
                              href={item.source_url}
                              target="_blank"
                              rel="noreferrer"
                              className="komb-inset inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap px-3 text-xs font-semibold text-brand hover:bg-brand-tint"
                            >
                              NAFDAC page
                              <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.6} />
                            </a>
                          </div>

                          <div className="mt-3.5 flex flex-wrap gap-2 text-[11px]">
                            {item.record.fabricated_reg_numbers.map((n) => (
                              <span key={`f-${n}`} className="font-mono-tabular rounded-lg bg-stop-tint px-2.5 py-1 font-medium text-stop">
                                Fabricated: {n}
                              </span>
                            ))}
                            {item.record.cloned_reg_numbers.map((n) => (
                              <span key={`c-${n}`} className="font-mono-tabular rounded-lg bg-caution-tint px-2.5 py-1 font-medium text-caution">
                                Cloned: {n}
                              </span>
                            ))}
                            {item.record.affected_batches.map((b) => (
                              <span key={`b-${b}`} className="komb-inset font-mono-tabular px-2.5 py-1 text-ink">
                                Batch: {b}
                              </span>
                            ))}
                          </div>

                          {item.audit_notes.length > 0 && (
                            <ul className="komb-inset mt-3.5 space-y-1 p-3 text-[11.5px] leading-snug text-ink-2">
                              {item.audit_notes.map((note, idx) => (
                                <li key={idx}>{note}</li>
                              ))}
                            </ul>
                          )}

                          {isEditing && activeToken && (
                            <div className="komb-inset mt-4 space-y-3 p-4 text-xs">
                              <p className="font-semibold text-ink">Edit extracted fields before approving</p>
                              <div className="grid gap-2.5 sm:grid-cols-2">
                                <input
                                  value={editProduct}
                                  onChange={(e) => setEditProduct(e.target.value)}
                                  placeholder="Product name"
                                  className="komb-field px-3 py-2 text-xs"
                                />
                                <input
                                  value={editMaker}
                                  onChange={(e) => setEditMaker(e.target.value)}
                                  placeholder="Stated manufacturer"
                                  className="komb-field px-3 py-2 text-xs"
                                />
                                <input
                                  value={editFabricated}
                                  onChange={(e) => setEditFabricated(e.target.value)}
                                  placeholder="Fabricated NRNs (comma separated)"
                                  className="komb-field font-mono-tabular px-3 py-2 text-xs"
                                />
                                <input
                                  value={editCloned}
                                  onChange={(e) => setEditCloned(e.target.value)}
                                  placeholder="Cloned NRNs (comma separated)"
                                  className="komb-field font-mono-tabular px-3 py-2 text-xs"
                                />
                                <input
                                  value={editBatches}
                                  onChange={(e) => setEditBatches(e.target.value)}
                                  placeholder="Affected batches (comma separated)"
                                  className="komb-field font-mono-tabular px-3 py-2 text-xs sm:col-span-2"
                                />
                              </div>
                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleDecision(item.alert_id, "approve", true)}
                                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-safe-fill px-4 text-xs font-semibold text-on-fill disabled:opacity-50"
                                >
                                  <Check className="h-3.5 w-3.5" strokeWidth={1.6} />
                                  Save &amp; approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingId(null)}
                                  className="komb-surface h-9 rounded-full px-4 text-xs font-semibold text-ink-2"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          )}

                          {activeToken && !isEditing && (
                            <div className="mt-4 flex flex-wrap gap-2 pt-4 shadow-[inset_0_1px_0_var(--color-line)]">
                              {item.status !== "approved" && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleDecision(item.alert_id, "approve")}
                                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-safe-fill px-4 text-xs font-semibold text-on-fill disabled:opacity-50"
                                >
                                  <Check className="h-3.5 w-3.5" strokeWidth={1.6} />
                                  Approve live
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => startEdit(item)}
                                className="komb-inset inline-flex h-9 items-center gap-1.5 px-4 text-xs font-semibold text-ink hover:bg-brand-tint hover:text-brand disabled:opacity-50"
                              >
                                <Pencil className="h-3.5 w-3.5" strokeWidth={1.6} />
                                Edit &amp; approve
                              </button>
                              {item.status !== "rejected" && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleDecision(item.alert_id, "reject")}
                                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-stop-tint px-4 text-xs font-semibold text-stop disabled:opacity-50"
                                >
                                  <X className="h-3.5 w-3.5" strokeWidth={1.6} />
                                  Reject
                                </button>
                              )}
                              {item.status !== "pending" && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleDecision(item.alert_id, "pending")}
                                  className="komb-inset inline-flex h-9 items-center gap-1.5 px-4 text-xs font-semibold text-ink-2 hover:text-ink disabled:opacity-50"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.6} />
                                  Move to pending
                                </button>
                              )}
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {tab === "reports" && (
              <section key="reports" className="space-y-4 motion-safe:animate-tab">
                {!activeToken ? (
                  <p className="komb-inset p-8 text-center text-xs text-ink-3">
                    Unlock reviewer controls above to inspect and triage submitted safety reports.
                  </p>
                ) : reports.length === 0 ? (
                  <p className="komb-inset p-8 text-center text-xs text-ink-3">
                    No community safety reports logged yet.
                  </p>
                ) : (
                  <div className="space-y-4">
                    {reports.map((rpt) => (
                      <article key={rpt.report_id} className="komb-surface p-5 sm:p-6">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold ${REPORT_BADGES[rpt.status]}`}>
                                {rpt.status.replace(/_/g, " ")}
                              </span>
                              <span className="font-mono-tabular text-xs font-semibold text-ink">{rpt.report_id}</span>
                              <span className="font-mono-tabular text-[11px] text-ink-3">{formatDate(rpt.created_at)}</span>
                            </div>
                            <h2 className="mt-2 text-base font-semibold text-ink">
                              {rpt.product_name || "Unnamed pack"} · {rpt.lga}
                              {rpt.ward ? ` (${rpt.ward})` : ""}
                            </h2>
                            <p className="font-mono-tabular mt-1 text-xs text-ink-2">
                              NRN: {rpt.nafdac_reg_no || "None"} · Batch: {rpt.batch_no || "None"} · Exp: {rpt.exp_date || "None"}
                            </p>
                          </div>

                          <select
                            aria-label={`Status for ${rpt.report_id}`}
                            disabled={busyId === rpt.report_id}
                            value={rpt.status}
                            onChange={(e) => void handleReportStatus(rpt.report_id, e.target.value as ReportStatus)}
                            className="komb-field px-3.5 py-2 text-xs font-semibold outline-none"
                          >
                            <option value="submitted">Submitted</option>
                            <option value="forwarded_to_nafdac">Forwarded to NAFDAC</option>
                            <option value="resolved">Resolved</option>
                            <option value="dismissed">Dismissed</option>
                          </select>
                        </div>

                        {rpt.reporter_note && (
                          <p className="komb-inset mt-3 px-3.5 py-2.5 text-xs text-ink">{rpt.reporter_note}</p>
                        )}
                        {rpt.contact_optional && (
                          <p className="mt-2 text-[11.5px] text-ink-2">Contact: {rpt.contact_optional}</p>
                        )}
                        {rpt.findings.length > 0 && (
                          <p className="font-mono-tabular mt-2 text-[11px] text-ink-3">
                            Findings: {rpt.findings.join(", ")}
                          </p>
                        )}
                      </article>
                    ))}
                  </div>
                )}
              </section>
            )}

            {tab === "runs" && (
              <section key="runs" className="komb-slab overflow-x-auto motion-safe:animate-tab">
                {runs.length === 0 ? (
                  <p className="p-8 text-center text-xs text-ink-3">No watcher runs recorded yet.</p>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="bg-raised/55 text-[11px] uppercase tracking-[0.06em] text-ink-3">
                      <tr>
                        <th className="px-5 py-3.5 font-semibold">Run time</th>
                        <th className="px-5 py-3.5 font-semibold">Listed</th>
                        <th className="px-5 py-3.5 font-semibold">New</th>
                        <th className="px-5 py-3.5 font-semibold">Queued</th>
                        <th className="px-5 py-3.5 font-semibold">Errors</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {runs.map((run) => (
                        <tr key={run.id} className="transition-colors hover:bg-raised/30">
                          <td className="font-mono-tabular whitespace-nowrap px-5 py-3.5 text-ink">
                            {formatDate(run.ran_at)}
                          </td>
                          <td className="font-mono-tabular px-5 py-3.5 text-ink-2">{run.listed}</td>
                          <td className="font-mono-tabular px-5 py-3.5 text-ink-2">{run.new_found}</td>
                          <td className="font-mono-tabular px-5 py-3.5 text-ink-2">
                            {run.queued.length > 0 ? run.queued.join(", ") : "none"}
                          </td>
                          <td className="px-5 py-3.5 text-stop">
                            {run.errors.length > 0 ? run.errors.join("; ") : "none"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
