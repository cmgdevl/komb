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
  not_medicine: "border border-line bg-raised text-ink-3",
};

const REPORT_BADGES: Record<ReportStatus, string> = {
  submitted: "bg-caution-tint text-caution",
  forwarded_to_nafdac: "bg-brand-tint text-brand",
  resolved: "bg-safe-tint text-safe",
  dismissed: "border border-line bg-raised text-ink-3",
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

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-5 px-4 py-6 lg:px-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink">Alert &amp; safety review console</h1>
            <p className="mt-1 text-xs leading-relaxed text-ink-2 sm:text-sm">
              Human-in-the-loop approval for NAFDAC notices read by the watcher agent, plus triage for community safety reports.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void refreshQueue()}
              className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border border-line-strong bg-card px-3.5 text-xs font-medium text-ink hover:border-brand disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} strokeWidth={1.5} />
              Refresh
            </button>
            {activeToken && (
              <button
                type="button"
                data-testid="run-watcher-btn"
                disabled={runningWatcher}
                onClick={() => void handleRunWatcher()}
                className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl bg-brand-fill px-3.5 text-xs font-medium text-on-fill hover:bg-brand-fill-hover disabled:opacity-50"
              >
                {runningWatcher ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" strokeWidth={1.5} />}
                Check NAFDAC now
              </button>
            )}
          </div>
        </div>

        {!databaseConfigured ? (
          <div className="rounded-2xl border border-caution-line bg-caution-tint p-4 text-xs text-caution">
            <p className="font-semibold">Database not configured</p>
            <p className="mt-1 text-ink-2">
              Set <code className="font-mono-tabular">DATABASE_URL</code> (and <code className="font-mono-tabular">ALERT_AGENT_TOKEN</code>) to enable the persistent NAFDAC alert watcher queue and community safety report storage.
            </p>
          </div>
        ) : (
          <>
            <section className="rounded-2xl border border-line-strong bg-card p-4 shadow-float">
              {activeToken ? (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-medium text-safe">
                    <CheckCircle2 className="h-4 w-4" strokeWidth={1.5} />
                    Reviewer session active (actions enabled)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveToken("");
                      setReports([]);
                      setAuthMessage(null);
                    }}
                    className="rounded-lg border border-line-strong px-2.5 py-1 text-xs font-medium text-ink-2 hover:border-stop hover:text-stop"
                  >
                    Lock session
                  </button>
                </div>
              ) : (
                <form onSubmit={handleUnlock} className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <KeyRound className="h-4 w-4 shrink-0 text-ink-3" strokeWidth={1.5} />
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
                      className="w-full rounded-xl border border-line-strong bg-canvas px-3 py-2 text-xs text-ink placeholder:text-ink-3 outline-none focus:border-brand disabled:opacity-50"
                    />
                  </div>
                  <button
                    type="submit"
                    data-testid="reviewer-unlock-btn"
                    disabled={!authConfigured || refreshing || !tokenInput.trim()}
                    className="shrink-0 rounded-xl bg-brand-fill px-4 py-2 text-xs font-medium text-on-fill hover:bg-brand-fill-hover disabled:opacity-45"
                  >
                    Unlock reviewer controls
                  </button>
                </form>
              )}
              {authMessage && <p className="mt-2 text-xs text-ink-2">{authMessage}</p>}
            </section>

            {actionMessage && (
              <p className="rounded-xl border border-safe-line bg-safe-tint px-3.5 py-2 text-xs text-safe">
                {actionMessage}
              </p>
            )}
            {actionError && (
              <p className="rounded-xl border border-stop-line bg-stop-tint px-3.5 py-2 text-xs text-stop">
                {actionError}
              </p>
            )}

            <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-2xl border border-line bg-card p-3.5">
                <p className="text-[11px] text-ink-3">Pending review</p>
                <p data-testid="queue-pending-count" className="font-mono-tabular mt-1 text-xl font-semibold text-caution">
                  {queue?.pending ?? 0}
                </p>
              </div>
              <div className="rounded-2xl border border-line bg-card p-3.5">
                <p className="text-[11px] text-ink-3">Approved (live)</p>
                <p className="font-mono-tabular mt-1 text-xl font-semibold text-safe">{queue?.approved ?? 0}</p>
              </div>
              <div className="rounded-2xl border border-line bg-card p-3.5">
                <p className="text-[11px] text-ink-3">Not medicine / rejected</p>
                <p className="font-mono-tabular mt-1 text-xl font-semibold text-ink-2">
                  {(queue?.not_medicine ?? 0) + (queue?.rejected ?? 0)}
                </p>
              </div>
              <div className="rounded-2xl border border-line bg-card p-3.5">
                <p className="text-[11px] text-ink-3">Open safety reports</p>
                <p className="font-mono-tabular mt-1 text-xl font-semibold text-ink">
                  {reportsSummary.open} / {reportsSummary.total}
                </p>
              </div>
            </section>

            <div className="flex flex-wrap items-center gap-2 border-b border-line pb-3">
              <button
                type="button"
                onClick={() => setTab("alerts")}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium ${
                  tab === "alerts" ? "border-brand bg-brand-tint text-brand" : "border-line bg-card text-ink-2 hover:text-ink"
                }`}
              >
                <ShieldAlert className="h-3.5 w-3.5" strokeWidth={1.5} />
                NAFDAC alert queue ({items.length})
              </button>
              <button
                type="button"
                onClick={() => setTab("reports")}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium ${
                  tab === "reports" ? "border-brand bg-brand-tint text-brand" : "border-line bg-card text-ink-2 hover:text-ink"
                }`}
              >
                <Flag className="h-3.5 w-3.5" strokeWidth={1.5} />
                Safety reports ({reportsSummary.total})
              </button>
              <button
                type="button"
                onClick={() => setTab("runs")}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium ${
                  tab === "runs" ? "border-brand bg-brand-tint text-brand" : "border-line bg-card text-ink-2 hover:text-ink"
                }`}
              >
                <Bot className="h-3.5 w-3.5" strokeWidth={1.5} />
                Watcher runs ({runs.length})
              </button>
            </div>

            {tab === "alerts" && (
              <section key="alerts" className="space-y-3 motion-safe:animate-tab">
                <div className="flex flex-wrap gap-1.5">
                  {(["pending", "approved", "rejected", "not_medicine", "all"] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStatusFilter(st)}
                      className={`h-8 rounded-full border px-3 text-xs font-medium capitalize transition-colors ${
                        statusFilter === st
                          ? "border-brand bg-brand-tint text-brand"
                          : "border-line bg-card text-ink-2 hover:text-ink"
                      }`}
                    >
                      {st.replace("_", " ")}
                    </button>
                  ))}
                </div>

                {filteredItems.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-line-strong p-6 text-center text-xs text-ink-3">
                    No alerts in &ldquo;{statusFilter.replace("_", " ")}&rdquo;.
                  </p>
                ) : (
                  <div className="space-y-3">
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
                          className="rounded-2xl border border-line bg-card p-4 shadow-float"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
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
                              <h2 className="mt-2 text-sm font-semibold text-ink">
                                {isExpanded ? item.record.product_name : clippedTitle.text}
                              </h2>
                              <p className="mt-0.5 text-xs leading-relaxed text-ink-2">
                                {isExpanded ? item.record.active_ingredient : clippedIngredient.text} · Maker:{" "}
                                {isExpanded ? item.record.stated_manufacturer : clippedMaker.text}
                              </p>
                              {hasOverflow && (
                                <button
                                  type="button"
                                  onClick={() => setExpandedId(isExpanded ? null : item.alert_id)}
                                  className="mt-1 text-[11px] font-medium text-brand hover:underline"
                                >
                                  {isExpanded ? "Show less" : "Show full extracted text"}
                                </button>
                              )}
                            </div>
                            <a
                              href={item.source_url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border border-line bg-raised px-3 text-xs font-medium text-brand hover:border-brand"
                            >
                              NAFDAC page
                              <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.5} />
                            </a>
                          </div>

                          <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
                            {item.record.fabricated_reg_numbers.map((n) => (
                              <span key={`f-${n}`} className="font-mono-tabular rounded-lg bg-stop-tint px-2 py-0.5 text-stop">
                                Fabricated: {n}
                              </span>
                            ))}
                            {item.record.cloned_reg_numbers.map((n) => (
                              <span key={`c-${n}`} className="font-mono-tabular rounded-lg bg-caution-tint px-2 py-0.5 text-caution">
                                Cloned: {n}
                              </span>
                            ))}
                            {item.record.affected_batches.map((b) => (
                              <span key={`b-${b}`} className="font-mono-tabular rounded-lg border border-line bg-raised px-2 py-0.5 text-ink">
                                Batch: {b}
                              </span>
                            ))}
                          </div>

                          {item.audit_notes.length > 0 && (
                            <ul className="mt-3 space-y-1 rounded-xl border border-line bg-raised/70 p-2.5 text-[11px] leading-snug text-ink-2">
                              {item.audit_notes.map((note, idx) => (
                                <li key={idx}>{note}</li>
                              ))}
                            </ul>
                          )}

                          {isEditing && activeToken && (
                            <div className="mt-3 space-y-2 rounded-xl border border-brand/30 bg-canvas p-3 text-xs">
                              <p className="font-semibold text-ink">Edit extracted fields before approving</p>
                              <div className="grid gap-2 sm:grid-cols-2">
                                <input
                                  value={editProduct}
                                  onChange={(e) => setEditProduct(e.target.value)}
                                  placeholder="Product name"
                                  className="rounded-lg border border-line-strong bg-card px-2.5 py-1.5 text-xs text-ink"
                                />
                                <input
                                  value={editMaker}
                                  onChange={(e) => setEditMaker(e.target.value)}
                                  placeholder="Stated manufacturer"
                                  className="rounded-lg border border-line-strong bg-card px-2.5 py-1.5 text-xs text-ink"
                                />
                                <input
                                  value={editFabricated}
                                  onChange={(e) => setEditFabricated(e.target.value)}
                                  placeholder="Fabricated NRNs (comma separated)"
                                  className="font-mono-tabular rounded-lg border border-line-strong bg-card px-2.5 py-1.5 text-xs text-ink"
                                />
                                <input
                                  value={editCloned}
                                  onChange={(e) => setEditCloned(e.target.value)}
                                  placeholder="Cloned NRNs (comma separated)"
                                  className="font-mono-tabular rounded-lg border border-line-strong bg-card px-2.5 py-1.5 text-xs text-ink"
                                />
                                <input
                                  value={editBatches}
                                  onChange={(e) => setEditBatches(e.target.value)}
                                  placeholder="Affected batches (comma separated)"
                                  className="font-mono-tabular sm:col-span-2 rounded-lg border border-line-strong bg-card px-2.5 py-1.5 text-xs text-ink"
                                />
                              </div>
                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleDecision(item.alert_id, "approve", true)}
                                  className="inline-flex items-center gap-1 rounded-xl bg-safe-fill px-3 py-1.5 text-xs font-medium text-on-fill disabled:opacity-50"
                                >
                                  <Check className="h-3.5 w-3.5" strokeWidth={1.5} />
                                  Save &amp; approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingId(null)}
                                  className="rounded-xl border border-line-strong bg-card px-3 py-1.5 text-xs font-medium text-ink-2"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          )}

                          {activeToken && !isEditing && (
                            <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
                              {item.status !== "approved" && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleDecision(item.alert_id, "approve")}
                                  className="inline-flex items-center gap-1 rounded-xl bg-safe-fill px-3 py-1.5 text-xs font-medium text-on-fill disabled:opacity-50"
                                >
                                  <Check className="h-3.5 w-3.5" strokeWidth={1.5} />
                                  Approve live
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => startEdit(item)}
                                className="inline-flex items-center gap-1 rounded-xl border border-line-strong bg-card px-3 py-1.5 text-xs font-medium text-ink hover:border-brand disabled:opacity-50"
                              >
                                <Pencil className="h-3.5 w-3.5" strokeWidth={1.5} />
                                Edit &amp; approve
                              </button>
                              {item.status !== "rejected" && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleDecision(item.alert_id, "reject")}
                                  className="inline-flex items-center gap-1 rounded-xl border border-stop-line bg-stop-tint px-3 py-1.5 text-xs font-medium text-stop disabled:opacity-50"
                                >
                                  <X className="h-3.5 w-3.5" strokeWidth={1.5} />
                                  Reject
                                </button>
                              )}
                              {item.status !== "pending" && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleDecision(item.alert_id, "pending")}
                                  className="inline-flex items-center gap-1 rounded-xl border border-line-strong bg-card px-3 py-1.5 text-xs font-medium text-ink-2 hover:text-ink disabled:opacity-50"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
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
              <section key="reports" className="space-y-3 motion-safe:animate-tab">
                {!activeToken ? (
                  <p className="rounded-2xl border border-dashed border-line-strong p-6 text-center text-xs text-ink-3">
                    Unlock reviewer controls above to inspect and triage submitted safety reports.
                  </p>
                ) : reports.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-line-strong p-6 text-center text-xs text-ink-3">
                    No community safety reports logged yet.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {reports.map((rpt) => (
                      <article key={rpt.report_id} className="rounded-2xl border border-line bg-card p-4 shadow-float">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold ${REPORT_BADGES[rpt.status]}`}>
                                {rpt.status.replace(/_/g, " ")}
                              </span>
                              <span className="font-mono-tabular text-xs font-semibold text-ink">{rpt.report_id}</span>
                              <span className="font-mono-tabular text-[11px] text-ink-3">{formatDate(rpt.created_at)}</span>
                            </div>
                            <h2 className="mt-1.5 text-sm font-semibold text-ink">
                              {rpt.product_name || "Unnamed pack"} · {rpt.lga}
                              {rpt.ward ? ` (${rpt.ward})` : ""}
                            </h2>
                            <p className="font-mono-tabular mt-0.5 text-xs text-ink-2">
                              NRN: {rpt.nafdac_reg_no || "None"} · Batch: {rpt.batch_no || "None"} · Exp: {rpt.exp_date || "None"}
                            </p>
                          </div>

                          <select
                            aria-label={`Status for ${rpt.report_id}`}
                            disabled={busyId === rpt.report_id}
                            value={rpt.status}
                            onChange={(e) => void handleReportStatus(rpt.report_id, e.target.value as ReportStatus)}
                            className="rounded-xl border border-line-strong bg-canvas px-3 py-1.5 text-xs font-medium text-ink outline-none focus:border-brand"
                          >
                            <option value="submitted">Submitted</option>
                            <option value="forwarded_to_nafdac">Forwarded to NAFDAC</option>
                            <option value="resolved">Resolved</option>
                            <option value="dismissed">Dismissed</option>
                          </select>
                        </div>

                        {rpt.reporter_note && (
                          <p className="mt-2 rounded-xl bg-raised px-3 py-2 text-xs text-ink">{rpt.reporter_note}</p>
                        )}
                        {rpt.contact_optional && (
                          <p className="mt-1.5 text-[11.5px] text-ink-2">Contact: {rpt.contact_optional}</p>
                        )}
                        {rpt.findings.length > 0 && (
                          <p className="font-mono-tabular mt-1.5 text-[11px] text-ink-3">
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
              <section key="runs" className="rounded-2xl border border-line bg-card p-4 shadow-float motion-safe:animate-tab">
                {runs.length === 0 ? (
                  <p className="text-center text-xs text-ink-3">No watcher runs recorded yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-line text-[11px] text-ink-3">
                        <tr>
                          <th className="py-2 pr-3 font-medium">Run time</th>
                          <th className="py-2 pr-3 font-medium">Listed</th>
                          <th className="py-2 pr-3 font-medium">New</th>
                          <th className="py-2 pr-3 font-medium">Queued</th>
                          <th className="py-2 font-medium">Errors</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {runs.map((run) => (
                          <tr key={run.id}>
                            <td className="font-mono-tabular whitespace-nowrap py-2 pr-3 text-ink">
                              {formatDate(run.ran_at)}
                            </td>
                            <td className="font-mono-tabular py-2 pr-3 text-ink-2">{run.listed}</td>
                            <td className="font-mono-tabular py-2 pr-3 text-ink-2">{run.new_found}</td>
                            <td className="font-mono-tabular py-2 pr-3 text-ink-2">
                              {run.queued.length > 0 ? run.queued.join(", ") : "none"}
                            </td>
                            <td className="py-2 text-stop">
                              {run.errors.length > 0 ? run.errors.join("; ") : "none"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
