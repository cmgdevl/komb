"use client";

import { CheckCircle2, CircleDashed } from "lucide-react";
import type { ScanResponse } from "@/lib/schemas";
import { layerStatusStyle } from "@/lib/verdict-ui";

export function EvidenceSheet({ result }: { result: ScanResponse }) {
  const { extracted, verification } = result;
  const notChecked: string[] = [];

  if (!extracted.nafdac_reg_no) {
    notChecked.push("NAFDAC registration number was not visible or provided");
  }
  if (!extracted.batch_no) {
    notChecked.push("Batch number was not read; check the carton against batch-specific recalls");
  }
  if (!extracted.exp_date) {
    notChecked.push("Expiry date was not read; verify the stamped date on the pack");
  }
  if (extracted.has_mas_scratch_panel !== false) {
    notChecked.push("MAS scratch-code PIN (scratch and text free SMS to verify this exact unit)");
  }
  if (result.mode_used === "offline_local") {
    notChecked.push("Live NAFDAC Greenbook lookup and shared Kwara LGA radar (offline)");
  }
  notChecked.push("Laboratory assay (a photo or label check cannot test chemical contents)");

  return (
    <section
      data-testid="evidence-sheet"
      aria-label="Evidence checklist"
      className="rounded-2xl border border-line bg-card p-3.5"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink">
            <CheckCircle2 className="h-3.5 w-3.5 text-brand" strokeWidth={1.5} />
            Checked
          </p>
          <ul className="mt-2 space-y-1.5">
            {verification.layers_checked.map((layer) => {
              const st = layerStatusStyle(layer.status);
              return (
                <li key={layer.layer} className="flex items-center justify-between gap-2 text-[11.5px]">
                  <span className="flex min-w-0 items-center gap-1.5 text-ink-2">
                    <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${st.dot}`} />
                    <span className="truncate">{layer.label}</span>
                  </span>
                  <span className={`shrink-0 text-[10.5px] font-medium ${st.text}`}>{st.label}</span>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="border-t border-line pt-3 sm:border-l sm:border-t-0 sm:pl-3 sm:pt-0">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-2">
            <CircleDashed className="h-3.5 w-3.5 text-ink-3" strokeWidth={1.5} />
            Not checked yet
          </p>
          <ul className="mt-2 space-y-1.5 text-[11.5px] leading-snug text-ink-2">
            {notChecked.map((item) => (
              <li key={item} className="flex items-start gap-1.5">
                <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-ink-3" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
