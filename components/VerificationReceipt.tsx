"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Check, Link2, Mail, Phone, Printer } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import type { LookupReceipt } from "@/lib/lookups";
import type { VerdictLevel } from "@/lib/schemas";
import { verdictPalette } from "@/lib/verdict-ui";

interface NafdacContacts {
  sf_alert_email: string;
  complaints_toll_free: string;
  adr_sms_shortcode: string;
  med_safety_url: string;
}

export function VerificationReceipt({
  receipt,
  contacts,
}: {
  receipt: LookupReceipt;
  contacts: NafdacContacts;
}) {
  const [copiedLink, setCopiedLink] = useState(false);
  const vStyle = verdictPalette(receipt.verdict as VerdictLevel);
  const VerdictIcon = vStyle.Icon;

  async function copyShareUrl() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      setCopiedLink(false);
    }
  }

  const recheckParams = new URLSearchParams();
  if (receipt.reg_no) recheckParams.set("nrn", receipt.reg_no);
  if (receipt.product) recheckParams.set("name", receipt.product);

  return (
    <div className="komb-grade flex min-h-dvh flex-col text-ink">
      <AppHeader />

      <main className="mx-auto w-full max-w-2xl flex-1 space-y-5 px-4 py-6 lg:px-6">
        <div className="komb-no-print flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-mono-tabular text-xs font-medium text-ink-3">Komb verification receipt</p>
            <h1 className="font-mono-tabular text-xl font-semibold tracking-tight text-ink">{receipt.scan_id}</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void copyShareUrl()}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line-strong bg-card px-3 text-xs font-medium text-ink hover:border-brand"
            >
              {copiedLink ? <Check className="h-3.5 w-3.5 text-safe" strokeWidth={1.5} /> : <Link2 className="h-3.5 w-3.5" strokeWidth={1.5} />}
              {copiedLink ? "Link copied" : "Copy link"}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line-strong bg-card px-3 text-xs font-medium text-ink hover:border-brand"
            >
              <Printer className="h-3.5 w-3.5" strokeWidth={1.5} />
              Print / PDF
            </button>
          </div>
        </div>

        <article
          data-testid="verification-receipt"
          className={`rounded-tile border p-5 shadow-panel motion-safe:animate-rise ${vStyle.card}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${vStyle.badge}`}>
              <VerdictIcon className="h-4 w-4" strokeWidth={1.5} />
              {vStyle.label}
            </span>
            <span className="font-mono-tabular text-xs text-ink-3">
              {new Date(receipt.created_at).toLocaleString()}
            </span>
          </div>

          <h2 className={`mt-3 text-lg font-semibold ${vStyle.heading}`}>
            {receipt.product || "Unnamed medicine pack"}
          </h2>
          <p className="mt-1 text-xs text-ink-2">
            Checked in {receipt.ward ? `${receipt.ward}, ` : ""}
            {receipt.lga} LGA, Kwara State ({receipt.mode.replace("_", " ")})
          </p>

          <dl className="mt-4 grid grid-cols-2 gap-3 rounded-2xl border border-line bg-card p-4 text-xs sm:grid-cols-3">
            <div>
              <dt className="text-[10px] uppercase tracking-wide text-ink-3">NAFDAC number</dt>
              <dd className="font-mono-tabular mt-0.5 font-semibold text-ink">{receipt.reg_no || "None"}</dd>
            </div>
            <div>
              <dt className="text-[10px] uppercase tracking-wide text-ink-3">Batch number</dt>
              <dd className="font-mono-tabular mt-0.5 font-semibold text-ink">{receipt.batch || "None"}</dd>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <dt className="text-[10px] uppercase tracking-wide text-ink-3">Manufacturer</dt>
              <dd className="mt-0.5 font-medium text-ink">{receipt.manufacturer || "Not recorded"}</dd>
            </div>
          </dl>

          {receipt.reasons.length > 0 && (
            <div className="mt-3 rounded-2xl border border-line bg-card p-3.5 text-xs">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-2">Triggered NAFDAC rules</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {receipt.reasons.map((code) => (
                  <span
                    key={code}
                    className="font-mono-tabular rounded-lg border border-line bg-raised px-2 py-1 text-[11px] font-medium text-ink"
                  >
                    {code}
                  </span>
                ))}
              </div>
            </div>
          )}

          <p className="mt-4 text-[11.5px] leading-relaxed text-ink-2">
            This receipt records what Komb checked against NAFDAC alerts, blacklisted companies, and Greenbook records at the time shown. It is not a laboratory certificate of chemical purity.
          </p>
        </article>

        <div className="komb-no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-card p-4 text-xs shadow-float">
          <div className="flex flex-wrap items-center gap-3 text-ink-2">
            <a href={`tel:${contacts.complaints_toll_free}`} className="inline-flex items-center gap-1 font-medium text-ink hover:text-brand">
              <Phone className="h-3.5 w-3.5" strokeWidth={1.5} />
              NAFDAC {contacts.complaints_toll_free}
            </a>
            <a href={`mailto:${contacts.sf_alert_email}`} className="inline-flex items-center gap-1 font-medium text-ink hover:text-brand">
              <Mail className="h-3.5 w-3.5" strokeWidth={1.5} />
              {contacts.sf_alert_email}
            </a>
          </div>
          <Link
            href={recheckParams.toString() ? `/?${recheckParams.toString()}` : "/"}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand-fill px-3.5 font-medium text-on-fill hover:bg-brand-fill-hover"
          >
            Re-check this pack
            <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
          </Link>
        </div>
      </main>
    </div>
  );
}
