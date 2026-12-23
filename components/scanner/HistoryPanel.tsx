"use client";

import { Download, Trash2 } from "lucide-react";
import { formatLogTime, logBadge } from "@/lib/scan-log-format";
import { clearScanLogs, useScanLogs } from "@/lib/client-stores";
import type { ClientLogRecord } from "@/lib/schemas";

export function HistoryPanel({ onOpen, onExport }: { onOpen: (item: ClientLogRecord) => void; onExport: () => void }) {
  const logs = useScanLogs();
  return (
    <section id="history" aria-labelledby="history-heading" className="komb-surface flex-1 p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 id="history-heading" className="text-[13px] font-semibold tracking-[-0.01em] text-ink">
            Recent checks
          </h2>
          <span
            data-testid="ledger-count"
            className="font-mono-tabular rounded-full bg-brand-tint px-2 py-0.5 text-[10.5px] font-semibold text-brand"
          >
            {logs.length}
          </span>
        </div>
        {logs.length > 0 && (
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={onExport}
              className="komb-inset inline-flex h-8 items-center gap-1 px-2.5 text-[11px] font-medium text-ink transition-colors hover:text-brand"
            >
              <Download className="h-3 w-3" strokeWidth={1.5} />
              CSV
            </button>
            <button
              type="button"
              onClick={() => clearScanLogs()}
              className="komb-inset inline-flex h-8 w-8 items-center justify-center text-ink-3 transition-colors hover:text-stop"
              aria-label="Clear scan log"
            >
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
            </button>
          </div>
        )}
      </div>

      {logs.length === 0 ? (
        <p className="komb-inset mt-3 px-3.5 py-4 text-center text-[11.5px] leading-relaxed text-ink-3">
          Checked products appear here on this device for re-opening or CSV export.
        </p>
      ) : (
        <ul className="mt-3 space-y-1.5">
          {logs.slice(0, 20).map((item) => {
            const badge = logBadge(item.verdict);
            return (
              <li key={item.scan_id}>
                <button
                  type="button"
                  onClick={() => onOpen(item)}
                  className="komb-inset w-full px-3 py-2.5 text-left text-xs transition-colors hover:bg-brand-tint/60"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="min-w-0 truncate text-[12px] font-semibold text-ink">{item.product_name}</p>
                    <span className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold ${badge.cls}`}>
                      {badge.label}
                    </span>
                  </div>
                  <p className="font-mono-tabular mt-0.5 truncate text-[10.5px] text-ink-3">
                    {formatLogTime(item.scanned_at)} · {item.nafdac_reg_no || "No code"} · {item.lga}
                  </p>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
