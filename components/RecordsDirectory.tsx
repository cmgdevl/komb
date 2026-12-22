"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  BookOpen,
  ExternalLink,
  Loader2,
  Mail,
  MessageSquare,
  Phone,
  Search,
  ShieldAlert,
} from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { readJsonSafely } from "@/lib/scan-errors";
import { normalizeText } from "@/lib/verification-engine";

interface DirectoryAlert {
  alert_id: string;
  date_issued: string;
  severity: string;
  product_name: string;
  active_ingredient: string;
  fabricated_reg_numbers: string[];
  cloned_reg_numbers: string[];
  affected_batches: string[];
  stated_manufacturer: string;
  red_flags: string[];
  source_url: string;
  origin: "verified_seed" | "watcher_approved";
}

interface BlacklistItem {
  manufacturer_name: string;
  local_marketer: string;
  date_listed: string;
  reason: string;
  source_url: string;
}

interface RegistryItem {
  nafdac_reg_no: string;
  product_name: string;
  active_ingredient: string;
  strength: string;
  manufacturer: string;
  aliases?: string[];
  status: string;
  source?: string;
}

type DirectoryTab = "alerts" | "blacklist" | "registry" | "mas";

function matches(fields: Array<string | null | undefined>, query: string): boolean {
  if (!query.trim()) return true;
  const q = query.trim().toLowerCase();
  const raw = fields.filter(Boolean).join(" ").toLowerCase();
  if (raw.includes(q)) return true;
  const norm = normalizeText(raw);
  const needle = normalizeText(q);
  return Boolean(needle) && norm.includes(needle);
}

export function RecordsDirectory({
  initialAlerts,
  blacklist,
  localRegistry,
  masVendors,
  nafdacContacts,
  greenbookLiveEnabled,
}: {
  initialAlerts: DirectoryAlert[];
  blacklist: BlacklistItem[];
  localRegistry: RegistryItem[];
  masVendors: Array<{ vendor: string; shortcode: string }>;
  nafdacContacts: {
    sf_alert_email: string;
    complaints_toll_free: string;
    enquiries_line: string;
    med_safety_url: string;
    greenbook_url: string;
    adr_sms_shortcode: string;
    adr_sms_note: string;
  };
  greenbookLiveEnabled: boolean;
}) {
  const [tab, setTab] = useState<DirectoryTab>("alerts");
  const [query, setQuery] = useState("");
  const [liveRows, setLiveRows] = useState<RegistryItem[]>([]);
  const [liveTotal, setLiveTotal] = useState<number>(0);
  const [liveSearchedQuery, setLiveSearchedQuery] = useState<string | null>(null);
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const filteredAlerts = initialAlerts.filter((a) =>
    matches(
      [
        a.alert_id,
        a.product_name,
        a.active_ingredient,
        a.stated_manufacturer,
        ...a.fabricated_reg_numbers,
        ...a.cloned_reg_numbers,
        ...a.affected_batches,
        ...a.red_flags,
      ],
      query
    )
  );

  const filteredBlacklist = blacklist.filter((b) =>
    matches([b.manufacturer_name, b.local_marketer, b.reason, b.date_listed], query)
  );

  const filteredLocalRegistry = localRegistry.filter((g) =>
    matches(
      [g.nafdac_reg_no, g.product_name, g.active_ingredient, g.strength, g.manufacturer, ...(g.aliases ?? [])],
      query
    )
  );

  async function handleLiveGreenbookSearch(e: React.FormEvent) {
    e.preventDefault();
    const q = query.trim();
    if (q.length < 2) return;
    setTab("registry");
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLiveLoading(true);
    setLiveError(null);
    try {
      const res = await fetch(`/api/records?q=${encodeURIComponent(q)}&live=1`, {
        cache: "no-store",
        signal: controller.signal,
      });
      const data = (await readJsonSafely(res)) as
        | { live_registry?: { rows: RegistryItem[]; total: number; available: boolean } }
        | undefined;
      if (!res.ok || !data?.live_registry) {
        setLiveError("Could not reach the live NAFDAC Greenbook right now.");
        return;
      }
      if (!data.live_registry.available) {
        setLiveError("Live NAFDAC Greenbook lookup is unavailable or disabled on this server.");
        setLiveRows([]);
        setLiveTotal(0);
      } else {
        setLiveRows(data.live_registry.rows);
        setLiveTotal(data.live_registry.total);
      }
      setLiveSearchedQuery(q);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setLiveError("Network error while searching live NAFDAC Greenbook.");
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setLiveLoading(false);
    }
  }

  return (
    <div className="komb-grade flex min-h-dvh flex-col text-ink">
      <AppHeader />

      <main className="mx-auto w-full max-w-5xl flex-1 space-y-5 px-4 py-6 lg:px-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink">NAFDAC safety records</h1>
            <p className="mt-1 text-xs leading-relaxed text-ink-2 sm:text-sm">
              Verified NAFDAC alerts, blacklisted companies, and Greenbook records powering every Komb check.
            </p>
          </div>
          <Link
            href="/"
            className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-brand-fill px-3.5 text-xs font-medium text-on-fill hover:bg-brand-fill-hover"
          >
            Check a medicine pack
            <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
          </Link>
        </div>

        <form onSubmit={handleLiveGreenbookSearch} className="rounded-tile border border-line-strong bg-card p-3 shadow-float">
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" strokeWidth={1.5} />
              <input
                data-testid="records-search-input"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by medicine name, NAFDAC reg no (e.g. 04-6433), batch, or company..."
                className="w-full rounded-xl border border-line-strong bg-canvas py-2.5 pl-9 pr-3 text-sm text-ink placeholder:text-ink-3 outline-none focus:border-brand sm:text-[13px]"
              />
            </div>
            {greenbookLiveEnabled && (
              <button
                type="submit"
                data-testid="live-greenbook-search-btn"
                disabled={liveLoading || query.trim().length < 2}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-brand-fill px-4 py-2.5 text-xs font-medium text-on-fill hover:bg-brand-fill-hover disabled:opacity-45"
              >
                {liveLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <BookOpen className="h-3.5 w-3.5" strokeWidth={1.5} />}
                Search live Greenbook
              </button>
            )}
          </div>
        </form>

        <div className="flex flex-wrap items-center gap-2 border-b border-line pb-3">
          <button
            type="button"
            data-testid="tab-alerts"
            onClick={() => setTab("alerts")}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors ${
              tab === "alerts"
                ? "border-brand bg-brand-tint text-brand"
                : "border-line bg-card text-ink-2 hover:text-ink"
            }`}
          >
            <ShieldAlert className="h-3.5 w-3.5" strokeWidth={1.5} />
            Active alerts
            <span className="font-mono-tabular rounded-full bg-canvas px-1.5 py-0.5 text-[10.5px]">
              {filteredAlerts.length}
            </span>
          </button>

          <button
            type="button"
            data-testid="tab-blacklist"
            onClick={() => setTab("blacklist")}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors ${
              tab === "blacklist"
                ? "border-brand bg-brand-tint text-brand"
                : "border-line bg-card text-ink-2 hover:text-ink"
            }`}
          >
            <Ban className="h-3.5 w-3.5" strokeWidth={1.5} />
            Blacklisted companies
            <span className="font-mono-tabular rounded-full bg-canvas px-1.5 py-0.5 text-[10.5px]">
              {filteredBlacklist.length}
            </span>
          </button>

          <button
            type="button"
            data-testid="tab-registry"
            onClick={() => setTab("registry")}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors ${
              tab === "registry"
                ? "border-brand bg-brand-tint text-brand"
                : "border-line bg-card text-ink-2 hover:text-ink"
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" strokeWidth={1.5} />
            Greenbook index
            <span className="font-mono-tabular rounded-full bg-canvas px-1.5 py-0.5 text-[10.5px]">
              {filteredLocalRegistry.length}
            </span>
          </button>

          <button
            type="button"
            data-testid="tab-mas"
            onClick={() => setTab("mas")}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors ${
              tab === "mas"
                ? "border-brand bg-brand-tint text-brand"
                : "border-line bg-card text-ink-2 hover:text-ink"
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" strokeWidth={1.5} />
            MAS &amp; Reporting
            <span className="font-mono-tabular rounded-full bg-canvas px-1.5 py-0.5 text-[10.5px]">
              {masVendors.length}
            </span>
          </button>
        </div>

        {tab === "alerts" && (
          <section key="alerts" aria-label="Active NAFDAC alerts" className="space-y-3 motion-safe:animate-tab">
            {filteredAlerts.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-line-strong p-6 text-center text-xs text-ink-3">
                No NAFDAC alerts matched &ldquo;{query}&rdquo;.
              </p>
            ) : (
              filteredAlerts.map((alert) => (
                <article
                  key={alert.alert_id}
                  data-testid="alert-card"
                  className="rounded-2xl border border-line border-l-4 border-l-stop-fill bg-card p-4 shadow-float"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-stop-fill px-2.5 py-0.5 text-[11px] font-semibold text-on-fill">
                          {alert.severity}
                        </span>
                        <span className="font-mono-tabular text-xs font-semibold text-ink">
                          Alert {alert.alert_id}
                        </span>
                        <span className="font-mono-tabular text-[11px] text-ink-3">{alert.date_issued}</span>
                        {alert.origin === "watcher_approved" && (
                          <span className="rounded-full border border-brand/30 bg-brand-tint px-2 py-0.5 text-[10px] font-medium text-brand">
                            Watcher approved
                          </span>
                        )}
                      </div>
                      <h2 className="mt-2 text-base font-semibold text-ink">{alert.product_name}</h2>
                      <p className="mt-0.5 text-xs text-ink-2">
                        {alert.active_ingredient} · Stated maker: {alert.stated_manufacturer}
                      </p>
                    </div>
                    {alert.source_url && (
                      <a
                        href={alert.source_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-line-strong bg-raised px-3 text-xs font-medium text-brand transition-colors hover:border-brand"
                      >
                        NAFDAC notice
                        <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.5} />
                      </a>
                    )}
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
                    {alert.fabricated_reg_numbers.map((nrn) => (
                      <span key={`fab-${nrn}`} className="font-mono-tabular rounded-lg bg-stop-tint px-2 py-1 font-medium text-stop">
                        Fabricated NRN: {nrn}
                      </span>
                    ))}
                    {alert.cloned_reg_numbers.map((nrn) => (
                      <span key={`cln-${nrn}`} className="font-mono-tabular rounded-lg bg-caution-tint px-2 py-1 font-medium text-caution">
                        Cloned NRN: {nrn}
                      </span>
                    ))}
                    {alert.affected_batches.map((b) => (
                      <span key={`bat-${b}`} className="font-mono-tabular rounded-lg border border-line bg-raised px-2 py-1 text-ink">
                        Batch: {b}
                      </span>
                    ))}
                  </div>

                  <ul className="mt-3 space-y-1 text-xs leading-relaxed text-ink-2">
                    {alert.red_flags.map((flag, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-stop" strokeWidth={1.5} />
                        <span>{flag}</span>
                      </li>
                    ))}
                  </ul>
                </article>
              ))
            )}
          </section>
        )}

        {tab === "blacklist" && (
          <section key="blacklist" aria-label="Blacklisted companies" className="grid gap-3 motion-safe:animate-tab md:grid-cols-2">
            {filteredBlacklist.length === 0 ? (
              <p className="col-span-full rounded-2xl border border-dashed border-line-strong p-6 text-center text-xs text-ink-3">
                No blacklisted companies matched &ldquo;{query}&rdquo;.
              </p>
            ) : (
              filteredBlacklist.map((item) => (
                <article
                  key={`${item.manufacturer_name}-${item.local_marketer}`}
                  data-testid="blacklist-card"
                  className="rounded-2xl border border-line bg-card p-4 shadow-float"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="text-sm font-semibold text-ink">{item.manufacturer_name}</h2>
                      {item.local_marketer !== item.manufacturer_name && (
                        <p className="mt-0.5 text-xs text-ink-2">Local marketer: {item.local_marketer}</p>
                      )}
                      <p className="font-mono-tabular mt-0.5 text-[11px] text-ink-3">Listed {item.date_listed}</p>
                    </div>
                    {item.source_url && (
                      <a
                        href={item.source_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-line bg-raised px-2.5 text-[11px] font-medium text-brand hover:border-brand"
                      >
                        Notice
                        <ExternalLink className="h-3 w-3" strokeWidth={1.5} />
                      </a>
                    )}
                  </div>
                  <p className="mt-2.5 text-xs leading-relaxed text-ink-2">{item.reason}</p>
                </article>
              ))
            )}
          </section>
        )}

        {tab === "registry" && (
          <section key="registry" aria-label="NAFDAC Greenbook registry" className="space-y-4 motion-safe:animate-tab">
            {liveError && (
              <p className="rounded-xl border border-caution-line bg-caution-tint px-3.5 py-2.5 text-xs text-caution">
                {liveError}
              </p>
            )}

            {liveSearchedQuery && (
              <div className="space-y-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="text-xs font-semibold uppercase tracking-wide text-brand">
                    Live NAFDAC Greenbook results for &ldquo;{liveSearchedQuery}&rdquo;
                  </h2>
                  <span className="font-mono-tabular text-[11px] text-ink-3">
                    Showing {liveRows.length} of {liveTotal}
                  </span>
                </div>
                {liveRows.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-line-strong p-4 text-center text-xs text-ink-3">
                    No live Greenbook rows matched &ldquo;{liveSearchedQuery}&rdquo;.
                  </p>
                ) : (
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {liveRows.map((rec) => (
                      <div key={`live-${rec.nafdac_reg_no}-${rec.product_name}`} className="rounded-2xl border border-brand/30 bg-card p-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono-tabular rounded-lg bg-brand-tint px-2 py-0.5 text-xs font-semibold text-brand">
                            {rec.nafdac_reg_no}
                          </span>
                          <span className="text-[11px] text-ink-3">{rec.status || "Listed"}</span>
                        </div>
                        <p className="mt-2 text-sm font-semibold text-ink">{rec.product_name}</p>
                        <p className="mt-0.5 text-xs text-ink-2">
                          {rec.active_ingredient}
                          {rec.strength ? ` · ${rec.strength}` : ""}
                        </p>
                        <p className="mt-0.5 text-[11.5px] text-ink-3">{rec.manufacturer}</p>
                        <Link
                          href={`/?nrn=${encodeURIComponent(rec.nafdac_reg_no)}&name=${encodeURIComponent(rec.product_name)}`}
                          className="mt-2.5 inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline"
                        >
                          Verify pack with this NRN
                          <ArrowRight className="h-3 w-3" strokeWidth={1.5} />
                        </Link>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="space-y-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-2">
                  Offline-ready verified NAFDAC Greenbook index
                </h2>
                <span className="font-mono-tabular text-[11px] text-ink-3">
                  {filteredLocalRegistry.length} medicines
                </span>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {filteredLocalRegistry.map((rec) => (
                  <div
                    key={rec.nafdac_reg_no}
                    data-testid="registry-card"
                    className="rounded-2xl border border-line bg-card p-3.5 shadow-float"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-tabular rounded-lg border border-line bg-raised px-2 py-0.5 text-xs font-semibold text-ink">
                        {rec.nafdac_reg_no}
                      </span>
                      <span className="rounded-full bg-safe-tint px-2 py-0.5 text-[10.5px] font-medium text-safe">
                        {rec.status}
                      </span>
                    </div>
                    <p className="mt-2 text-sm font-semibold text-ink">{rec.product_name}</p>
                    <p className="mt-0.5 text-xs text-ink-2">
                      {rec.active_ingredient} · {rec.strength}
                    </p>
                    <p className="mt-0.5 text-[11.5px] text-ink-3">{rec.manufacturer}</p>
                    <Link
                      href={`/?nrn=${encodeURIComponent(rec.nafdac_reg_no)}&name=${encodeURIComponent(rec.product_name)}`}
                      className="mt-2.5 inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline"
                    >
                      Verify pack with this NRN
                      <ArrowRight className="h-3 w-3" strokeWidth={1.5} />
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}
        {tab === "mas" && (
          <section key="mas" aria-label="MAS scratch codes and NAFDAC reporting" className="space-y-4 motion-safe:animate-tab">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {masVendors.map((v) => (
                <article key={v.shortcode} className="rounded-2xl border border-line bg-card p-4 shadow-float">
                  <p className="text-sm font-semibold text-ink">{v.vendor}</p>
                  <p className="font-mono-tabular mt-1 text-2xl font-semibold text-brand">{v.shortcode}</p>
                  <p className="mt-1.5 text-xs leading-relaxed text-ink-2">
                    Scratch the silver MAS panel gently and send the PIN free by SMS to {v.shortcode}.
                  </p>
                  <a
                    href={`sms:${v.shortcode}`}
                    className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-xl bg-brand-fill px-3 text-xs font-medium text-on-fill hover:bg-brand-fill-hover"
                  >
                    <MessageSquare className="h-3.5 w-3.5" strokeWidth={1.5} />
                    Open SMS {v.shortcode}
                  </a>
                </article>
              ))}
            </div>

            <div className="rounded-2xl border border-line bg-card p-4 shadow-float">
              <h2 className="text-sm font-semibold text-ink">Official NAFDAC reporting channels</h2>
              <p className="mt-1 text-xs leading-relaxed text-ink-2">{nafdacContacts.adr_sms_note}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <a
                  href={`sms:${nafdacContacts.adr_sms_shortcode}`}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand-fill px-3.5 text-xs font-medium text-on-fill hover:bg-brand-fill-hover"
                >
                  <MessageSquare className="h-3.5 w-3.5" strokeWidth={1.5} />
                  PRASCOR SMS {nafdacContacts.adr_sms_shortcode}
                </a>
                <a
                  href={`tel:${nafdacContacts.complaints_toll_free}`}
                  className="font-mono-tabular inline-flex h-9 items-center gap-1.5 rounded-xl border border-line-strong bg-raised px-3.5 text-xs font-medium text-ink hover:border-brand"
                >
                  <Phone className="h-3.5 w-3.5" strokeWidth={1.5} />
                  {nafdacContacts.complaints_toll_free}
                </a>
                <a
                  href={`mailto:${nafdacContacts.sf_alert_email}`}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line-strong bg-raised px-3.5 text-xs font-medium text-ink hover:border-brand"
                >
                  <Mail className="h-3.5 w-3.5" strokeWidth={1.5} />
                  {nafdacContacts.sf_alert_email}
                </a>
                <a
                  href={nafdacContacts.med_safety_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line-strong bg-raised px-3.5 text-xs font-medium text-brand hover:border-brand"
                >
                  Med Safety App
                  <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.5} />
                </a>
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
