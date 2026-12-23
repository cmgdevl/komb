"use client";

import Link from "next/link";
import { ArrowRight, Radio, RefreshCw, WifiOff } from "lucide-react";
import { formatClock } from "@/lib/scan-log-format";
import { refreshRadarFeed, useOnline, useRadarFeed } from "@/lib/client-stores";

export function RadarPanel() {
  const { feed: radarFeed, loading: radarLoading, error: radarError, updatedAt: radarUpdatedAt } = useRadarFeed();
  const isOnline = useOnline();
  const radarStale = Boolean(radarFeed && (radarError || !isOnline));
  const radarAlert = Boolean(radarFeed && radarFeed.active_clusters > 0);
  return (
    <section id="radar" aria-labelledby="radar-heading" className="komb-surface p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-tint text-brand">
            <Radio className="h-4 w-4" strokeWidth={1.6} />
          </span>
          <div className="min-w-0">
            <h2 id="radar-heading" className="text-[13px] font-semibold tracking-[-0.01em] text-ink">
              Kwara LGA radar
            </h2>
            <p className="font-mono-tabular text-[10.5px] text-ink-3">
              48h sightings
              {radarFeed && radarUpdatedAt ? ` · ${formatClock(radarUpdatedAt)}` : ""}
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={radarLoading}
          onClick={() => void refreshRadarFeed()}
          className="komb-inset inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap px-2.5 text-[11px] font-medium text-ink transition-colors hover:text-brand disabled:opacity-50"
        >
          <RefreshCw className={`h-3 w-3 ${radarLoading ? "animate-spin" : ""}`} strokeWidth={1.6} />
          Refresh
        </button>
      </div>

      {radarStale && (
        <p
          role="status"
          className="komb-inset mt-3 flex items-start gap-2 px-3 py-2 text-[11px] leading-snug text-ink-2"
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
          <div role="status" className="komb-inset mt-3 p-3.5 text-xs text-ink-2">
            <p className="font-medium text-ink">Radar unavailable</p>
            <p className="mt-0.5 text-[11px] leading-snug">Your own checks still work.</p>
            <button
              type="button"
              onClick={() => void refreshRadarFeed()}
              disabled={radarLoading || !isOnline}
              className="mt-2.5 inline-flex h-8 items-center gap-1 rounded-xl bg-card px-3 text-[11px] font-medium text-ink shadow-float hover:text-brand disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${radarLoading ? "animate-spin" : ""}`} strokeWidth={1.5} />
              Try again
            </button>
          </div>
        ) : (
          <div className="komb-inset mt-3 p-3.5 text-center text-[11px] text-ink-3" aria-busy="true">
            Loading sightings...
          </div>
        )
      ) : (
        <>
          <div className={`komb-inset mt-3 grid grid-cols-2 divide-x divide-line ${radarStale ? "opacity-70" : ""}`}>
            <div className="px-3.5 py-3">
              <p className="text-[10.5px] font-medium text-ink-3">Active alerts</p>
              <p
                data-testid="radar-active-clusters"
                className={`font-mono-tabular mt-1 text-2xl font-semibold tracking-[-0.02em] ${radarAlert ? "text-stop" : "text-ink"}`}
              >
                {radarFeed.active_clusters}
              </p>
            </div>
            <div className="px-3.5 py-3">
              <p className="text-[10.5px] font-medium text-ink-3">Watched (48h)</p>
              <p className="font-mono-tabular mt-1 text-2xl font-semibold tracking-[-0.02em] text-ink">
                {radarFeed.total_tracked_batches}
              </p>
            </div>
          </div>

          {radarFeed.items.length === 0 ? (
            <p className="mt-3 text-[11.5px] leading-relaxed text-ink-3">
              No flagged batches in 48h. 3 separate phones flagging one batch trigger an LGA alert.
            </p>
          ) : (
            <ul className="mt-3 space-y-2">
              {radarFeed.items.slice(0, 6).map((item) => {
                const pct = Math.min(100, Math.round((item.unique_sightings_48h / item.threshold) * 100));
                return (
                  <li
                    key={item.key}
                    data-testid="radar-item"
                    data-batch={item.batch}
                    data-cluster={String(item.cluster_active)}
                    className={`rounded-2xl p-3 ${item.cluster_active ? "bg-stop-tint" : "komb-inset"}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-[12px] font-semibold text-ink">
                          {item.lga} · <span className="font-mono-tabular">{item.batch}</span>
                        </p>
                        <p className="mt-0.5 truncate text-[11px] text-ink-2">
                          {item.product}
                          {item.wards.length > 0 ? ` · ${item.wards.join(", ")}` : ""}
                        </p>
                      </div>
                      <span
                        className={`font-mono-tabular shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          item.cluster_active ? "bg-stop-fill text-on-fill" : "bg-card text-ink shadow-float"
                        }`}
                      >
                        {item.cluster_active
                          ? `${item.unique_sightings_48h} · Alert`
                          : `${item.unique_sightings_48h} / ${item.threshold}`}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-canvas">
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
          <Link
            href="/radar"
            className="komb-inset mt-3 flex h-9 items-center justify-between px-3 text-[11.5px] font-semibold text-brand transition-colors hover:bg-brand-tint"
          >
            <span>Open all 16 Kwara LGAs</span>
            <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.6} />
          </Link>
        </>
      )}
    </section>
  );
}
