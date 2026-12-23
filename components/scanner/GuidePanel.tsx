"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import type { CatalogSummary } from "@/lib/seed-store";
import { VERDICT_GUIDE, verdictPalette } from "@/lib/verdict-ui";

export function GuidePanel({ catalog }: { catalog: CatalogSummary }) {
  const [showGuide, setShowGuide] = useState(false);
  return (
    <section id="guide" aria-labelledby="guide-heading" className="komb-surface p-3.5">
      <button
        type="button"
        onClick={() => setShowGuide((v) => !v)}
        aria-expanded={showGuide}
        className="flex w-full items-center justify-between gap-2 rounded-xl px-1.5 py-1 text-left text-xs font-semibold text-ink transition-colors hover:text-brand"
      >
        <span id="guide-heading">What the answers mean &amp; MAS codes</span>
        {showGuide ? (
          <ChevronUp className="h-3.5 w-3.5 text-ink-3" strokeWidth={1.6} />
        ) : (
          <ChevronDown className="h-3.5 w-3.5 text-ink-3" strokeWidth={1.6} />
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
                    <span className={`block text-xs font-semibold ${p.heading}`}>{p.label}</span>
                    <span className="mt-0.5 block text-[11px] leading-snug text-ink-2">{g.text}</span>
                  </span>
                </li>
              );
            })}
          </ul>
          <div className="komb-inset p-3">
            <p className="text-[11px] font-semibold text-ink">MAS scratch-code shortcodes</p>
            <ul className="font-mono-tabular mt-1.5 flex flex-wrap gap-x-2.5 gap-y-1 text-[11px] text-ink-2">
              {catalog.mas_vendors.map((v) => (
                <li key={`${v.vendor}-${v.shortcode}`}>
                  {v.vendor} {v.shortcode}
                </li>
              ))}
            </ul>
          </div>
          <p className="font-mono-tabular text-[10.5px] leading-snug text-ink-3">
            Index: {catalog.counts.nafdac_alerts} alerts · {catalog.counts.blacklisted_manufacturers} blacklisted ·{" "}
            {catalog.counts.greenbook_records} registry + live Greenbook · {catalog.counts.mas_vendors} MAS
          </p>
        </div>
      )}
    </section>
  );
}
