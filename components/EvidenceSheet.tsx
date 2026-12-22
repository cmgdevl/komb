"use client";

import { CheckCircle2, CircleDashed } from "lucide-react";
import type { ScanResponse } from "@/lib/schemas";
import { layerStatusStyle } from "@/lib/verdict-ui";

export function EvidenceSheet({ result }: { result: ScanResponse }) {
  const { extracted, verification } = result;
  const notChecked: string[] = [];

  if (!extracted.nafdac_reg_no && !extracted.son_cert_no && !extracted.barcode_gtin) {
    notChecked.push("No regulatory code or barcode read yet");
  }
  if (!extracted.batch_no && !extracted.serial_no) {
    notChecked.push("Batch or serial number not read (confirm on carton)");
  }
  if (!extracted.exp_date) {
    notChecked.push("Expiry date not read (check stamped date)");
  }
  if (verification.product_category === "medicine" && extracted.has_mas_scratch_panel !== false) {
    notChecked.push("MAS scratch-code PIN via free SMS");
  }
  if (result.mode_used === "offline_local") {
    notChecked.push("Live Greenbook & Kwara LGA radar (offline)");
  }
  notChecked.push("Lab assay (label checks cannot test chemical purity)");

  return (
    <section
      data-testid="evidence-sheet"
      aria-label="Evidence checklist"
      className="komb-surface p-4"
    >
      <div className="space-y-3.5">
        <div>
          <p className="flex items-center gap-1.5 font-mono-tabular text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ink">
            <CheckCircle2 className="h-3.5 w-3.5 text-brand" strokeWidth={1.6} />
            Checked
          </p>
          <ul className="mt-2.5 space-y-1.5">
            {verification.layers_checked.map((layer) => {
              const st = layerStatusStyle(layer.status);
              return (
                <li key={layer.layer} className="flex items-center justify-between gap-2 text-[11.5px]">
                  <span className="flex min-w-0 items-center gap-2 text-ink-2">
                    <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${st.dot}`} />
                    <span className="truncate">{layer.label}</span>
                  </span>
                  <span className={`shrink-0 whitespace-nowrap text-[10.5px] font-semibold ${st.text}`}>{st.label}</span>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="pt-3.5 shadow-[inset_0_1px_0_var(--color-line)]">
          <p className="flex items-center gap-1.5 font-mono-tabular text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ink-3">
            <CircleDashed className="h-3.5 w-3.5 text-ink-3" strokeWidth={1.6} />
            Not checked yet
          </p>
          <ul className="mt-2 space-y-1.5 text-[11.5px] leading-snug text-ink-2">
            {notChecked.map((item) => (
              <li key={item} className="flex items-start gap-2">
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
