"use client";

import Link from "next/link";
import { useState } from "react";
import {
  Activity,
  ArrowRight,
  Bell,
  CheckCircle2,
  Loader2,
  Lock,
  MapPin,
  Radio,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import type { ActiveRadarFeedItem, RadarFeedResponse } from "@/lib/client-stores";
import type { LookupInsights } from "@/lib/lookups";
import { readJsonSafely } from "@/lib/scan-errors";
import { verdictPalette } from "@/lib/verdict-ui";
import type { VerdictLevel } from "@/lib/schemas";

function formatRelative(iso: string): string {
  const mins = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  return `${hrs}h ago`;
}

function backendLabel(backend: string): string {
  if (backend === "postgres") return "Postgres live";
  if (backend === "upstash_redis") return "Upstash Redis";
  return "Local store";
}

function verdictBarFill(verdict: VerdictLevel): string {
  switch (verdict) {
    case "STOP_DO_NOT_TAKE":
      return "bg-stop-fill";
    case "CAUTION_CHECK_FURTHER":
      return "bg-caution-fill";
    case "NO_ALERT_VERIFY_MAS":
      return "bg-safe-fill";
    default:
      return "bg-info-fill";
  }
}

export function RadarDashboard({
  kwaraLgas,
  initialRadar,
  initialInsights,
  initialSubscriberCount,
  insightsProtected,
  databaseConfigured,
}: {
  kwaraLgas: string[];
  initialRadar: RadarFeedResponse;
  initialInsights: LookupInsights | null;
  initialSubscriberCount: number;
  insightsProtected: boolean;
  databaseConfigured: boolean;
}) {
  const [radar, setRadar] = useState<RadarFeedResponse>(initialRadar);
  const [insights, setInsights] = useState<LookupInsights | null>(initialInsights);
  const [subscriberCount, setSubscriberCount] = useState(initialSubscriberCount);
  const [subLga, setSubLga] = useState<string>("ALL");
  const [subChannel, setSubChannel] = useState<"email" | "whatsapp" | "webhook">("whatsapp");
  const [subDest, setSubDest] = useState("");
  const [subBusy, setSubBusy] = useState(false);
  const [subStatus, setSubStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [token, setToken] = useState("");
  const [loading, setLoading] = useState(false);
  const [insightsError, setInsightsError] = useState<string | null>(null);
  const [selectedLga, setSelectedLga] = useState<string>("ALL");

  async function handleSubscribe(e: React.FormEvent) {
    e.preventDefault();
    if (!subDest.trim()) return;
    setSubBusy(true);
    setSubStatus(null);
    try {
      const res = await fetch("/api/alerts/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lga: subLga,
          channel: subChannel,
          destination: subDest.trim(),
        }),
      });
      const data = (await readJsonSafely(res)) as { persisted?: boolean; message?: string } | undefined;
      if (!res.ok) {
        setSubStatus({ ok: false, text: data?.message || "Could not save alert watchlist." });
        return;
      }
      setSubDest("");
      if (data?.persisted) setSubscriberCount((c) => c + 1);
      setSubStatus({
        ok: true,
        text: data?.persisted
          ? `Subscribed to ${subLga === "ALL" ? "all 16 Kwara LGAs" : `${subLga} LGA`} alerts.`
          : "Watchlist validated (connect Postgres DATABASE_URL to persist alerts).",
      });
    } catch {
      setSubStatus({ ok: false, text: "Network error while saving alert watchlist." });
    } finally {
      setSubBusy(false);
    }
  }

  async function refreshAll(overrideToken?: string) {
    setLoading(true);
    setInsightsError(null);
    const activeToken = (overrideToken ?? token).trim();
    try {
      const radarRes = await fetch("/api/radar", { cache: "no-store" });
      const radarData = radarRes.ok ? ((await readJsonSafely(radarRes)) as RadarFeedResponse | undefined) : undefined;
      if (radarData && Array.isArray(radarData.items)) {
        setRadar(radarData);
      }

      if (databaseConfigured && (!insightsProtected || activeToken)) {
        const headers: Record<string, string> = {};
        if (activeToken) headers.Authorization = `Bearer ${activeToken}`;
        const insRes = await fetch("/api/insights", { cache: "no-store", headers });
        if (insRes.status === 401) {
          setInsightsError("Invalid insights token.");
        } else if (insRes.ok) {
          const insData = (await readJsonSafely(insRes)) as LookupInsights | undefined;
          if (insData) setInsights(insData);
        }
      }
    } finally {
      setLoading(false);
    }
  }

  const lgaRadarMap = new Map<string, { clusters: number; tracked: number }>();
  for (const item of radar.items) {
    const prev = lgaRadarMap.get(item.lga) ?? { clusters: 0, tracked: 0 };
    lgaRadarMap.set(item.lga, {
      clusters: prev.clusters + (item.cluster_active ? 1 : 0),
      tracked: prev.tracked + 1,
    });
  }

  const lgaInsightMap = new Map<string, { checks: number; flagged: number }>();
  for (const row of insights?.by_lga ?? []) {
    lgaInsightMap.set(row.lga, { checks: row.checks, flagged: row.flagged });
  }

  const visibleItems: ActiveRadarFeedItem[] =
    selectedLga === "ALL" ? radar.items : radar.items.filter((i) => i.lga === selectedLga);

  return (
    <div className="komb-grade flex min-h-dvh flex-col text-ink">
      <AppHeader />

      <section className="komb-page-band w-full px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <p className="font-mono-tabular text-[11px] font-medium tracking-[0.16em] text-brand uppercase">
                04 / Kwara State Outbreak Radar
              </p>
              <span className="komb-inset inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono-tabular text-[10.5px] font-medium text-ink-2">
                <span className="h-1.5 w-1.5 rounded-full bg-brand" />
                {backendLabel(radar.backend)}
              </span>
            </div>
            <h1 className="mt-2 text-[clamp(28px,3.4vw,42px)] font-semibold leading-[1.06] tracking-[-0.035em] text-ink">
              Rolling 48-hour{" "}
              <span className="font-editorial font-normal italic text-brand">surveillance</span> across 16 LGAs.
            </h1>
            <p className="mt-2 max-w-2xl text-xs leading-relaxed text-ink-2 sm:text-sm">
              Three separate phones flagging the same suspect batch within 48 hours trigger a live Kwara LGA cluster warning.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2.5">
            <button
              type="button"
              disabled={loading}
              onClick={() => void refreshAll()}
              className="komb-surface komb-surface-interactive inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-4 text-xs font-semibold text-ink disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-brand ${loading ? "animate-spin" : ""}`} strokeWidth={1.6} />
              Refresh live
            </button>
            <Link
              href="/scan"
              className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-brand-fill px-5 text-xs font-semibold text-on-fill shadow-float transition-colors hover:bg-brand-fill-hover"
            >
              Check a product
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
            </Link>
          </div>
        </div>
      </section>

      <main className="w-full flex-1 space-y-8 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
        <section
          aria-label="Summary metrics"
          className="komb-slab grid grid-cols-2 divide-y divide-line lg:grid-cols-4 lg:divide-x lg:divide-y-0"
        >
          <div className="p-5 sm:p-6">
            <p className="font-mono-tabular text-[11px] uppercase tracking-[0.1em] text-ink-3">Active clusters (48h)</p>
            <p
              data-testid="dashboard-active-clusters"
              className={`font-mono-tabular mt-2 text-3xl font-semibold tracking-[-0.03em] sm:text-4xl ${
                radar.active_clusters > 0 ? "text-stop" : "text-ink"
              }`}
            >
              {radar.active_clusters}
            </p>
          </div>
          <div className="p-5 sm:p-6">
            <p className="font-mono-tabular text-[11px] uppercase tracking-[0.1em] text-ink-3">Watched batches (48h)</p>
            <p className="font-mono-tabular mt-2 text-3xl font-semibold tracking-[-0.03em] text-ink sm:text-4xl">
              {radar.total_tracked_batches}
            </p>
          </div>
          <div className="p-5 sm:p-6">
            <p className="font-mono-tabular text-[11px] uppercase tracking-[0.1em] text-ink-3">Checks (last 7 days)</p>
            <p className="font-mono-tabular mt-2 text-3xl font-semibold tracking-[-0.03em] text-ink sm:text-4xl">
              {insights ? insights.total_checks : databaseConfigured ? "Locked" : "No DB"}
            </p>
          </div>
          <div className="p-5 sm:p-6">
            <p className="font-mono-tabular text-[11px] uppercase tracking-[0.1em] text-ink-3">Unique phones (7d)</p>
            <p className="font-mono-tabular mt-2 text-3xl font-semibold tracking-[-0.03em] text-ink sm:text-4xl">
              {insights ? insights.unique_devices : databaseConfigured ? "Locked" : "No DB"}
            </p>
          </div>
        </section>

        <section aria-labelledby="sightings-heading" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="sightings-heading" className="flex items-center gap-2 text-base font-semibold tracking-[-0.015em] text-ink">
              <Radio className="h-4 w-4 text-brand" strokeWidth={1.6} />
              Live 48h batch sightings
            </h2>
            <select
              aria-label="Filter sightings by LGA"
              value={selectedLga}
              onChange={(e) => setSelectedLga(e.target.value)}
              className="komb-field px-3.5 py-2 text-xs font-medium outline-none"
            >
              <option value="ALL">All 16 Kwara LGAs</option>
              {kwaraLgas.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </div>

          {visibleItems.length === 0 ? (
            <div className="komb-inset p-8 text-center text-xs text-ink-3">
              No flagged batches in the last 48 hours{selectedLga !== "ALL" ? ` for ${selectedLga}` : ""}.
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {visibleItems.map((item) => {
                const pct = Math.min(100, Math.round((item.unique_sightings_48h / item.threshold) * 100));
                return (
                  <article
                    key={item.key}
                    data-testid="dashboard-radar-item"
                    className={`relative overflow-hidden rounded-[22px] p-5 ${
                      item.cluster_active ? "bg-stop-tint shadow-float" : "komb-surface"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`absolute inset-y-4 left-0 w-1 rounded-r-full ${
                        item.cluster_active ? "bg-stop-fill" : "bg-brand-fill"
                      }`}
                    />
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-ink">
                          {item.lga} · <span className="font-mono-tabular">{item.batch}</span>
                        </p>
                        <p className="mt-0.5 text-xs text-ink-2">{item.product}</p>
                        {item.wards.length > 0 && (
                          <p className="mt-1 text-[11px] text-ink-3">Wards: {item.wards.join(", ")}</p>
                        )}
                      </div>
                      <span
                        className={`font-mono-tabular shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold ${
                          item.cluster_active ? "bg-stop-fill text-on-fill" : "komb-inset text-ink"
                        }`}
                      >
                        {item.cluster_active
                          ? `${item.unique_sightings_48h} · Cluster`
                          : `${item.unique_sightings_48h} / ${item.threshold}`}
                      </span>
                    </div>
                    <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-raised">
                      <div
                        className={`h-full rounded-full ${item.cluster_active ? "bg-stop-fill" : "bg-brand-fill"}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <p className="mt-2 font-mono-tabular text-[11px] text-ink-3">
                      Last seen {formatRelative(item.last_seen_iso)}
                    </p>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <section aria-labelledby="lga-grid-heading" className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="lga-grid-heading" className="flex items-center gap-2 text-base font-semibold tracking-[-0.015em] text-ink">
              <MapPin className="h-4 w-4 text-brand" strokeWidth={1.6} />
              16 Kwara State LGAs coverage
            </h2>
            {selectedLga !== "ALL" && (
              <button
                type="button"
                onClick={() => setSelectedLga("ALL")}
                className="text-xs font-semibold text-brand hover:underline"
              >
                Clear filter ({selectedLga})
              </button>
            )}
          </div>
          <div data-testid="lga-grid" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {kwaraLgas.map((lgaName) => {
              const r = lgaRadarMap.get(lgaName);
              const ins = lgaInsightMap.get(lgaName);
              const hasCluster = Boolean(r && r.clusters > 0);
              const isSelected = selectedLga === lgaName;
              return (
                <button
                  key={lgaName}
                  type="button"
                  onClick={() => setSelectedLga(isSelected ? "ALL" : lgaName)}
                  className={`komb-surface komb-surface-interactive flex flex-col justify-between p-4 text-left ${
                    hasCluster
                      ? "bg-stop-tint"
                      : isSelected
                        ? "bg-brand-tint ring-2 ring-brand/40"
                        : ""
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-[13px] font-semibold text-ink">{lgaName}</p>
                    {hasCluster ? (
                      <ShieldAlert className="h-4 w-4 shrink-0 text-stop" strokeWidth={1.6} />
                    ) : (
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          isSelected ? "bg-brand" : r && r.tracked > 0 ? "bg-caution-fill" : "bg-line-strong"
                        }`}
                      />
                    )}
                  </div>
                  <p className="font-mono-tabular mt-2.5 text-[11px] text-ink-2">
                    {r ? `${r.tracked} watched` : "0 watched"}
                    {ins ? ` · ${ins.checks} ${ins.checks === 1 ? "check" : "checks"}` : ""}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        <section aria-labelledby="insights-heading" className="space-y-4">
          <h2 id="insights-heading" className="flex items-center gap-2 text-base font-semibold tracking-[-0.015em] text-ink">
            <Activity className="h-4 w-4 text-brand" strokeWidth={1.6} />
            7-day check breakdown
          </h2>

          {!databaseConfigured ? (
            <p className="komb-surface p-5 text-xs text-ink-2">
              Weekly lookup totals require Postgres (<code className="font-mono-tabular">DATABASE_URL</code>). The 48-hour LGA radar above still tracks batches.
            </p>
          ) : !insights ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void refreshAll(token);
              }}
              className="komb-slab p-5"
            >
              <p className="flex items-center gap-2 text-xs font-semibold text-ink">
                <Lock className="h-3.5 w-3.5 text-brand" strokeWidth={1.6} />
                Insights token required
              </p>
              <p className="mt-1 text-xs text-ink-2">
                This server protects <code className="font-mono-tabular">/api/insights</code> with <code className="font-mono-tabular">INSIGHTS_TOKEN</code>.
              </p>
              <div className="mt-3.5 flex flex-wrap gap-2.5">
                <input
                  type="password"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="Enter INSIGHTS_TOKEN"
                  className="komb-field min-w-[220px] flex-1 px-3.5 py-2.5 text-xs outline-none"
                />
                <button
                  type="submit"
                  disabled={loading || !token.trim()}
                  className="h-10 rounded-full bg-brand-fill px-5 text-xs font-semibold text-on-fill shadow-float hover:bg-brand-fill-hover disabled:opacity-50"
                >
                  Unlock insights
                </button>
              </div>
              {insightsError && <p className="mt-2 text-xs font-medium text-stop">{insightsError}</p>}
            </form>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              <div className="komb-surface p-5 sm:p-6">
                <h3 className="font-mono-tabular text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-3">
                  By verdict
                </h3>
                {insights.by_verdict.length === 0 ? (
                  <p className="mt-4 text-xs text-ink-3">No checks logged in the last 7 days.</p>
                ) : (
                  <ul className="mt-4 space-y-3">
                    {insights.by_verdict.map((v) => {
                      const p = verdictPalette(v.verdict as VerdictLevel);
                      const pct = insights.total_checks > 0 ? Math.round((v.checks / insights.total_checks) * 100) : 0;
                      return (
                        <li key={v.verdict} className="space-y-1.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className={`font-semibold ${p.heading}`}>{p.label}</span>
                            <span className="font-mono-tabular text-ink-2">
                              {v.checks} ({pct}%)
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-raised">
                            <div
                              className={`h-full rounded-full ${verdictBarFill(v.verdict as VerdictLevel)}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <div className="komb-surface p-5 sm:p-6">
                <h3 className="font-mono-tabular text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-3">
                  Top checked products
                </h3>
                {insights.top_products.length === 0 ? (
                  <p className="mt-4 text-xs text-ink-3">No products checked in the last 7 days.</p>
                ) : (
                  <ul className="mt-4 divide-y divide-line text-xs">
                    {insights.top_products.map((p) => (
                      <li key={p.product} className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
                        <span className="truncate font-semibold text-ink">{p.product}</span>
                        <span className="font-mono-tabular shrink-0 text-ink-2">
                          {p.checks} {p.checks === 1 ? "check" : "checks"}
                          {p.flagged > 0 ? ` · ${p.flagged} flagged` : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </section>

        <section aria-labelledby="watchlist-heading" className="komb-slab p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 id="watchlist-heading" className="flex items-center gap-2 text-base font-semibold tracking-[-0.015em] text-ink">
                <Bell className="h-4 w-4 text-brand" strokeWidth={1.6} />
                Subscribe to Kwara LGA counterfeit alerts
              </h2>
              <p className="mt-1 text-xs text-ink-2">
                Receive cluster warnings and newly approved NAFDAC product alerts for your pharmacy, store, or LGA.
              </p>
            </div>
            {subscriberCount > 0 && (
              <span className="komb-inset font-mono-tabular rounded-full px-3 py-1 text-[11px] font-medium text-ink-2">
                {subscriberCount} active {subscriberCount === 1 ? "watcher" : "watchers"}
              </span>
            )}
          </div>
          <form onSubmit={handleSubscribe} data-testid="lga-subscribe-form" className="mt-4 grid gap-2.5 sm:grid-cols-12">
            <select
              aria-label="LGA to watch"
              value={subLga}
              onChange={(e) => setSubLga(e.target.value)}
              className="komb-field px-3.5 py-2.5 text-xs outline-none sm:col-span-3"
            >
              <option value="ALL">All 16 Kwara LGAs</option>
              {kwaraLgas.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
            <select
              aria-label="Alert delivery channel"
              value={subChannel}
              onChange={(e) => setSubChannel(e.target.value as "email" | "whatsapp" | "webhook")}
              className="komb-field px-3.5 py-2.5 text-xs outline-none sm:col-span-2"
            >
              <option value="whatsapp">WhatsApp</option>
              <option value="email">Email</option>
              <option value="webhook">Webhook</option>
            </select>
            <input
              data-testid="lga-subscribe-input"
              value={subDest}
              onChange={(e) => setSubDest(e.target.value)}
              placeholder={
                subChannel === "email"
                  ? "pharmacist@clinic.ng"
                  : subChannel === "webhook"
                    ? "https://your-clinic.ng/hooks/komb"
                    : "+2348012345678"
              }
              className="komb-field px-3.5 py-2.5 text-xs placeholder:text-ink-3 outline-none sm:col-span-5"
            />
            <button
              type="submit"
              data-testid="lga-subscribe-btn"
              disabled={subBusy || !subDest.trim()}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-brand-fill px-5 text-xs font-semibold text-on-fill shadow-float hover:bg-brand-fill-hover disabled:opacity-45 sm:col-span-2"
            >
              {subBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Bell className="h-3.5 w-3.5" strokeWidth={1.6} />}
              Subscribe
            </button>
          </form>
          {subStatus && (
            <p
              data-testid="lga-subscribe-status"
              className={`mt-3 flex items-center gap-1.5 text-xs font-medium ${subStatus.ok ? "text-safe" : "text-stop"}`}
            >
              {subStatus.ok && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.6} />}
              {subStatus.text}
            </p>
          )}
        </section>
      </main>
    </div>
  );
}
