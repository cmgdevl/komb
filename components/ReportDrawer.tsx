"use client";

import { useState } from "react";
import { CheckCircle2, Loader2, Send, Share2, X } from "lucide-react";
import { getOrCreateDeviceId } from "@/lib/client-stores";
import { readJsonSafely } from "@/lib/scan-errors";
import type { ScanResponse } from "@/lib/schemas";

interface ReportDrawerProps {
  result: ScanResponse;
  lga: string;
  ward: string;
  reportText: string;
  onClose: () => void;
}

export function ReportDrawer({ result, lga, ward, reportText, onClose }: ReportDrawerProps) {
  const [note, setNote] = useState("");
  const [contact, setContact] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<{ report_id: string; persisted: boolean } | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scan_id: result.scan_id,
          lga,
          ward: ward.trim() || undefined,
          product_name: result.extracted.product_name,
          nafdac_reg_no: result.extracted.nafdac_reg_no,
          batch_no: result.extracted.batch_no,
          exp_date: result.extracted.exp_date,
          stated_manufacturer: result.extracted.stated_manufacturer,
          verdict: result.verification.verdict,
          findings: result.verification.findings.filter((f) => f.severity !== "INFO").map((f) => f.code),
          reporter_note: note.trim() || undefined,
          contact_optional: contact.trim() || undefined,
          device_id: getOrCreateDeviceId(),
        }),
      });
      const data = (await readJsonSafely(res)) as
        | { report_id?: string; persisted?: boolean; message?: string }
        | undefined;
      if (!res.ok || !data?.report_id) {
        setError(data?.message || "Could not submit report right now. You can still copy or email the NAFDAC packet.");
        return;
      }
      setSubmitted({ report_id: data.report_id, persisted: Boolean(data.persisted) });
    } catch {
      setError("No connection to log the report on the server. Copy the report or call NAFDAC 0800-1-623322.");
    } finally {
      setSubmitting(false);
    }
  }

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(
    submitted ? `Ref ${submitted.report_id}\n${reportText}` : reportText
  )}`;

  return (
    <div
      data-testid="report-drawer"
      className="rounded-2xl border border-stop-line bg-card p-3.5 shadow-float motion-safe:animate-rise"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-ink">Log suspect pack report</p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close report form"
          className="rounded-lg p-1 text-ink-3 hover:bg-raised hover:text-ink"
        >
          <X className="h-3.5 w-3.5" strokeWidth={1.5} />
        </button>
      </div>

      {submitted ? (
        <div className="mt-2.5 space-y-2.5 text-xs">
          <div className="flex items-start gap-2 rounded-xl border border-safe-line bg-safe-tint p-2.5 text-safe">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
            <div>
              <p className="font-semibold">
                Report logged: <span data-testid="report-ref-id" className="font-mono-tabular">{submitted.report_id}</span>
              </p>
              <p className="mt-0.5 text-[11px] text-ink-2">
                {submitted.persisted
                  ? "Saved to Komb's review queue for Kwara surveillance follow-up. Also forward directly to NAFDAC below."
                  : "Reference generated locally. Forward this report directly to NAFDAC by email, WhatsApp, or 0800-1-623322."}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-fill px-3 py-1.5 text-xs font-medium text-on-fill hover:bg-brand-fill-hover"
            >
              <Share2 className="h-3.5 w-3.5" strokeWidth={1.5} />
              Share via WhatsApp
            </a>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-2.5 space-y-2 text-xs">
          <p className="text-[11.5px] leading-snug text-ink-2">
            Adds this suspect pack in <span className="font-medium text-ink">{ward ? `${ward}, ` : ""}{lga}</span> to
            Komb&apos;s safety report queue with a trackable reference ID.
          </p>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            maxLength={600}
            placeholder="Where did you see this pack? (e.g. chemist name, market area, seal issue)"
            className="w-full rounded-xl border border-line-strong bg-canvas px-3 py-2 text-xs text-ink placeholder:text-ink-3 outline-none focus:border-brand"
          />
          <input
            type="text"
            value={contact}
            onChange={(e) => setContact(e.target.value)}
            maxLength={120}
            placeholder="Optional phone or email for pharmacist/NAFDAC follow-up"
            className="w-full rounded-xl border border-line-strong bg-canvas px-3 py-2 text-xs text-ink placeholder:text-ink-3 outline-none focus:border-brand"
          />
          {error && <p className="text-[11px] text-stop">{error}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-xl bg-stop-fill px-3.5 py-2 text-xs font-medium text-on-fill hover:bg-stop-fill/90 disabled:opacity-50"
            >
              {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" strokeWidth={1.5} />}
              Submit report
            </button>
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-line-strong bg-canvas px-3 py-2 text-xs font-medium text-ink hover:border-brand"
            >
              <Share2 className="h-3.5 w-3.5" strokeWidth={1.5} />
              Share via WhatsApp
            </a>
          </div>
        </form>
      )}
    </div>
  );
}
