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

      <section className="komb-page-band w-full px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="font-mono-tabular text-[11px] font-medium tracking-[0.16em] text-brand uppercase">
              03 / Official Records &amp; MAS Directory
            </p>
            <h1 className="mt-2 text-[clamp(28px,3.4vw,42px)] font-semibold leading-[1.06] tracking-[-0.035em] text-ink">
              NAFDAC safety{" "}
              <span className="font-editorial font-normal italic text-brand">records</span> &amp; shortcodes.
            </h1>
            <p className="mt-2 max-w-2xl text-xs leading-relaxed text-ink-2 sm:text-sm">
              Verified public alerts, blacklisted companies, indexed Greenbook records, and official MAS SMS
              verification shortcodes powering every Komb check.
            </p>
          </div>
          <Link
            href="/scan"
            className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-brand-fill px-5 text-xs font-semibold text-on-fill shadow-float transition-colors hover:bg-brand-fill-hover"
          >
            Open live scanner
            <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
          </Link>
        </div>
      </section>

      <main className="w-full flex-1 space-y-6 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
        <form onSubmit={handleLiveGreenbookSearch} className="komb-slab p-3.5 sm:p-4">
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" strokeWidth={1.6} />
              <input
                data-testid="records-search-input"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by product name, NAFDAC reg no (e.g. 04-6433), batch, or company..."
                className="komb-field w-full py-2.5 pl-10 pr-4 text-sm placeholder:text-ink-3 outline-none sm:text-[13px]"
              />
            </div>
            {greenbookLiveEnabled && (
              <button
                type="submit"
                data-testid="live-greenbook-search-btn"
                disabled={liveLoading || query.trim().length < 2}
                className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-full bg-brand-fill px-5 text-xs font-semibold text-on-fill shadow-float transition-colors hover:bg-brand-fill-hover disabled:opacity-45"
              >
                {liveLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <BookOpen className="h-3.5 w-3.5" strokeWidth={1.6} />}
                Search live Greenbook
              </button>
            )}
          </div>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="komb-segment">
            <button
              type="button"
              data-testid="tab-alerts"
              onClick={() => setTab("alerts")}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-all ${
                tab === "alerts" ? "bg-card text-ink shadow-float" : "text-ink-2 hover:text-ink"
              }`}
            >
              <ShieldAlert className={`h-3.5 w-3.5 ${tab === "alerts" ? "text-brand" : ""}`} strokeWidth={1.6} />
              Active alerts
              <span className="font-mono-tabular rounded-full bg-raised px-1.5 py-0.5 text-[10.5px] text-ink-2">
                {filteredAlerts.length}
              </span>
            </button>

            <button
              type="button"
              data-testid="tab-blacklist"
              onClick={() => setTab("blacklist")}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-all ${
                tab === "blacklist" ? "bg-card text-ink shadow-float" : "text-ink-2 hover:text-ink"
              }`}
            >
              <Ban className={`h-3.5 w-3.5 ${tab === "blacklist" ? "text-brand" : ""}`} strokeWidth={1.6} />
              Blacklisted companies
              <span className="font-mono-tabular rounded-full bg-raised px-1.5 py-0.5 text-[10.5px] text-ink-2">
                {filteredBlacklist.length}
              </span>
            </button>

            <button
              type="button"
              data-testid="tab-registry"
              onClick={() => setTab("registry")}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-all ${
                tab === "registry" ? "bg-card text-ink shadow-float" : "text-ink-2 hover:text-ink"
              }`}
            >
              <BookOpen className={`h-3.5 w-3.5 ${tab === "registry" ? "text-brand" : ""}`} strokeWidth={1.6} />
              Greenbook index
              <span className="font-mono-tabular rounded-full bg-raised px-1.5 py-0.5 text-[10.5px] text-ink-2">
                {filteredLocalRegistry.length}
              </span>
            </button>

            <button
              type="button"
              data-testid="tab-mas"
              onClick={() => setTab("mas")}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-all ${
                tab === "mas" ? "bg-card text-ink shadow-float" : "text-ink-2 hover:text-ink"
              }`}
            >
              <MessageSquare className={`h-3.5 w-3.5 ${tab === "mas" ? "text-brand" : ""}`} strokeWidth={1.6} />
              MAS &amp; Reporting
              <span className="font-mono-tabular rounded-full bg-raised px-1.5 py-0.5 text-[10.5px] text-ink-2">
                {masVendors.length}
              </span>
            </button>
          </div>
        </div>

        {tab === "alerts" && (
          <section key="alerts" aria-label="Active NAFDAC alerts" className="grid gap-4 motion-safe:animate-tab lg:grid-cols-2">
            {filteredAlerts.length === 0 ? (
              <p className="komb-inset col-span-full p-8 text-center text-xs text-ink-3">
                No NAFDAC alerts matched &ldquo;{query}&rdquo;.
              </p>
            ) : (
              filteredAlerts.map((alert) => (
                <article
                  key={alert.alert_id}
                  data-testid="alert-card"
                  className="komb-surface relative overflow-hidden p-5 sm:p-6"
                >
                  <span aria-hidden="true" className="absolute inset-y-4 left-0 w-1 rounded-r-full bg-stop-fill" />
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-stop-fill px-2.5 py-0.5 text-[10.5px] font-semibold text-on-fill">
                          {alert.severity}
                        </span>
                        <span className="font-mono-tabular text-xs font-semibold text-ink">
                          Alert {alert.alert_id}
                        </span>
                        <span className="font-mono-tabular text-[11px] text-ink-3">{alert.date_issued}</span>
                        {alert.origin === "watcher_approved" && (
                          <span className="rounded-full bg-brand-tint px-2 py-0.5 text-[10px] font-semibold text-brand">
                            Watcher approved
                          </span>
                        )}
                      </div>
                      <h2 className="mt-2.5 text-lg font-semibold tracking-[-0.02em] text-ink">{alert.product_name}</h2>
                      <p className="mt-1 text-xs text-ink-2">
                        {alert.active_ingredient} · Stated maker: {alert.stated_manufacturer}
                      </p>
                    </div>
                    {alert.source_url && (
                      <a
                        href={alert.source_url}
                        target="_blank"
                        rel="noreferrer"
                        className="komb-inset inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap px-3 text-xs font-semibold text-brand transition-colors hover:bg-brand-tint"
                      >
                        NAFDAC notice
                        <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.6} />
                      </a>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2 text-[11px]">
                    {alert.fabricated_reg_numbers.map((nrn) => (
                      <span key={`fab-${nrn}`} className="font-mono-tabular rounded-lg bg-stop-tint px-2.5 py-1 font-semibold text-stop">
                        Fabricated NRN: {nrn}
                      </span>
                    ))}
                    {alert.cloned_reg_numbers.map((nrn) => (
                      <span key={`cln-${nrn}`} className="font-mono-tabular rounded-lg bg-caution-tint px-2.5 py-1 font-semibold text-caution">
                        Cloned NRN: {nrn}
                      </span>
                    ))}
                    {alert.affected_batches.map((b) => (
                      <span key={`bat-${b}`} className="komb-inset font-mono-tabular px-2.5 py-1 text-ink">
                        Batch: {b}
                      </span>
                    ))}
                  </div>

                  <ul className="mt-4 space-y-1.5 text-xs leading-relaxed text-ink-2">
                    {alert.red_flags.map((flag, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-stop" strokeWidth={1.6} />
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
          <section key="blacklist" aria-label="Blacklisted companies" className="grid gap-4 motion-safe:animate-tab md:grid-cols-2 lg:grid-cols-3">
            {filteredBlacklist.length === 0 ? (
              <p className="komb-inset col-span-full p-8 text-center text-xs text-ink-3">
                No blacklisted companies matched &ldquo;{query}&rdquo;.
              </p>
            ) : (
              filteredBlacklist.map((item) => (
                <article
                  key={`${item.manufacturer_name}-${item.local_marketer}`}
                  data-testid="blacklist-card"
                  className="komb-surface flex flex-col justify-between p-5"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-ink">{item.manufacturer_name}</h2>
                        {item.local_marketer !== item.manufacturer_name && (
                          <p className="mt-1 text-xs text-ink-2">Local marketer: {item.local_marketer}</p>
                        )}
                      </div>
                      {item.source_url && (
                        <a
                          href={item.source_url}
                          target="_blank"
                          rel="noreferrer"
                          className="komb-inset inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap px-2.5 text-[11px] font-semibold text-brand hover:bg-brand-tint"
                        >
                          Notice
                          <ExternalLink className="h-3 w-3" strokeWidth={1.6} />
                        </a>
                      )}
                    </div>
                    <p className="mt-3 text-xs leading-relaxed text-ink-2">{item.reason}</p>
                  </div>
                  <p className="font-mono-tabular mt-4 pt-3 text-[11px] text-ink-3 shadow-[inset_0_1px_0_var(--color-line)]">
                    Listed {item.date_listed}
                  </p>
                </article>
              ))
            )}
          </section>
        )}

        {tab === "registry" && (
          <section key="registry" aria-label="NAFDAC Greenbook registry" className="space-y-6 motion-safe:animate-tab">
            {liveError && (
              <p className="rounded-2xl bg-caution-tint px-4 py-3 text-xs font-medium text-caution">
                {liveError}
              </p>
            )}

            {liveSearchedQuery && (
              <div className="space-y-3">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="font-mono-tabular text-[11px] font-semibold uppercase tracking-[0.14em] text-brand">
                    Live NAFDAC Greenbook results for &ldquo;{liveSearchedQuery}&rdquo;
                  </h2>
                  <span className="font-mono-tabular text-[11px] text-ink-3">
                    Showing {liveRows.length} of {liveTotal}
                  </span>
                </div>
                {liveRows.length === 0 ? (
                  <p className="komb-inset p-6 text-center text-xs text-ink-3">
                    No live Greenbook rows matched &ldquo;{liveSearchedQuery}&rdquo;.
                  </p>
                ) : (
                  <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                    {liveRows.map((rec) => (
                      <div key={`live-${rec.nafdac_reg_no}-${rec.product_name}`} className="komb-surface flex flex-col justify-between p-5">
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono-tabular rounded-lg bg-brand-tint px-2.5 py-1 text-xs font-semibold text-brand">
                              {rec.nafdac_reg_no}
                            </span>
                            <span className="text-[11px] font-medium text-ink-3">{rec.status || "Listed"}</span>
                          </div>
                          <p className="mt-3 text-[15px] font-semibold text-ink">{rec.product_name}</p>
                          <p className="mt-1 text-xs text-ink-2">
                            {rec.active_ingredient}
                            {rec.strength ? ` · ${rec.strength}` : ""}
                          </p>
                          <p className="mt-1 text-[11.5px] text-ink-3">{rec.manufacturer}</p>
                        </div>
                        <Link
                          href={`/scan?nrn=${encodeURIComponent(rec.nafdac_reg_no)}&name=${encodeURIComponent(rec.product_name)}`}
                          className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-brand hover:underline"
                        >
                          Verify pack with this NRN
                          <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.6} />
                        </Link>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="font-mono-tabular text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-3">
                  Offline-ready verified NAFDAC Greenbook index
                </h2>
                <span className="font-mono-tabular text-[11px] text-ink-3">
                  {filteredLocalRegistry.length} medicines
                </span>
              </div>
              <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                {filteredLocalRegistry.map((rec) => (
                  <div
                    key={rec.nafdac_reg_no}
                    data-testid="registry-card"
                    className="komb-surface komb-surface-interactive flex flex-col justify-between p-5"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="komb-inset font-mono-tabular px-2.5 py-1 text-xs font-semibold text-ink">
                          {rec.nafdac_reg_no}
                        </span>
                        <span className="rounded-full bg-safe-tint px-2.5 py-0.5 text-[10.5px] font-semibold text-safe">
                          {rec.status}
                        </span>
                      </div>
                      <p className="mt-3 text-[15px] font-semibold tracking-[-0.015em] text-ink">{rec.product_name}</p>
                      <p className="mt-1 text-xs text-ink-2">
                        {rec.active_ingredient} · {rec.strength}
                      </p>
                      <p className="mt-1 text-[11.5px] text-ink-3">{rec.manufacturer}</p>
                    </div>
                    <Link
                      href={`/scan?nrn=${encodeURIComponent(rec.nafdac_reg_no)}&name=${encodeURIComponent(rec.product_name)}`}
                      className="mt-4 inline-flex items-center gap-1.5 pt-3 text-xs font-semibold text-brand shadow-[inset_0_1px_0_var(--color-line)] hover:underline"
                    >
                      Verify pack with this NRN
                      <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.6} />
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {tab === "mas" && (
          <section key="mas" aria-label="MAS scratch codes and NAFDAC reporting" className="space-y-5 motion-safe:animate-tab">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {masVendors.map((v) => (
                <article key={v.shortcode} className="komb-surface komb-surface-interactive flex flex-col justify-between p-6">
                  <div>
                    <p className="text-sm font-semibold text-ink">{v.vendor}</p>
                    <p className="font-mono-tabular mt-2 text-3xl font-semibold tracking-[-0.03em] text-brand">{v.shortcode}</p>
                    <p className="mt-2 text-xs leading-relaxed text-ink-2">
                      Scratch the silver MAS panel gently and send the PIN free by SMS to {v.shortcode}.
                    </p>
                  </div>
                  <a
                    href={`sms:${v.shortcode}`}
                    className="mt-5 inline-flex h-9 w-fit items-center gap-1.5 rounded-full bg-brand-fill px-4 text-xs font-semibold text-on-fill shadow-float hover:bg-brand-fill-hover"
                  >
                    <MessageSquare className="h-3.5 w-3.5" strokeWidth={1.6} />
                    Open SMS {v.shortcode}
                  </a>
                </article>
              ))}
            </div>

            <div className="komb-slab p-6">
              <h2 className="text-base font-semibold text-ink">Official NAFDAC reporting channels</h2>
              <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-ink-2">{nafdacContacts.adr_sms_note}</p>
              <div className="mt-4 flex flex-wrap gap-2.5">
                <a
                  href={`sms:${nafdacContacts.adr_sms_shortcode}`}
                  className="inline-flex h-10 items-center gap-1.5 rounded-full bg-brand-fill px-4 text-xs font-semibold text-on-fill shadow-float hover:bg-brand-fill-hover"
                >
                  <MessageSquare className="h-3.5 w-3.5" strokeWidth={1.6} />
                  PRASCOR SMS {nafdacContacts.adr_sms_shortcode}
                </a>
                <a
                  href={`tel:${nafdacContacts.complaints_toll_free}`}
                  className="komb-inset font-mono-tabular inline-flex h-10 items-center gap-1.5 px-4 text-xs font-semibold text-ink hover:bg-brand-tint hover:text-brand"
                >
                  <Phone className="h-3.5 w-3.5" strokeWidth={1.6} />
                  {nafdacContacts.complaints_toll_free}
                </a>
                <a
                  href={`mailto:${nafdacContacts.sf_alert_email}`}
                  className="komb-inset inline-flex h-10 items-center gap-1.5 px-4 text-xs font-semibold text-ink hover:bg-brand-tint hover:text-brand"
                >
                  <Mail className="h-3.5 w-3.5" strokeWidth={1.6} />
                  {nafdacContacts.sf_alert_email}
                </a>
                <a
                  href={nafdacContacts.med_safety_url}
                  target="_blank"
                  rel="noreferrer"
                  className="komb-inset inline-flex h-10 items-center gap-1.5 px-4 text-xs font-semibold text-brand hover:bg-brand-tint"
                >
                  Med Safety App
                  <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.6} />
                </a>
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
