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

      <section className="komb-page-band komb-no-print w-full px-4 py-7 sm:px-6 lg:px-10">
        <div className="mx-auto flex w-full max-w-3xl flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono-tabular text-[11px] font-medium tracking-[0.16em] text-brand uppercase">
              Verification Receipt
            </p>
            <h1 className="font-mono-tabular mt-1.5 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
              {receipt.scan_id}
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void copyShareUrl()}
              className="komb-surface komb-surface-interactive inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold text-ink"
            >
              {copiedLink ? <Check className="h-3.5 w-3.5 text-safe" strokeWidth={1.6} /> : <Link2 className="h-3.5 w-3.5 text-brand" strokeWidth={1.6} />}
              {copiedLink ? "Link copied" : "Copy link"}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="komb-surface komb-surface-interactive inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold text-ink"
            >
              <Printer className="h-3.5 w-3.5 text-brand" strokeWidth={1.6} />
              Print / PDF
            </button>
          </div>
        </div>
      </section>

      <main className="mx-auto w-full max-w-3xl flex-1 space-y-5 px-4 py-6 sm:px-6 lg:py-8">
        <article
          data-testid="verification-receipt"
          className={`komb-slab p-6 motion-safe:animate-rise ${vStyle.card}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-semibold ${vStyle.badge}`}>
              <VerdictIcon className="h-4 w-4" strokeWidth={1.6} />
              {vStyle.label}
            </span>
            <span className="font-mono-tabular text-xs text-ink-3">
              {new Date(receipt.created_at).toLocaleString()}
            </span>
          </div>

          <h2 className={`mt-4 text-xl font-semibold tracking-[-0.02em] ${vStyle.heading}`}>
            {receipt.product || "Unnamed product"}
          </h2>
          <p className="mt-1 text-xs text-ink-2">
            Checked in {receipt.ward ? `${receipt.ward}, ` : ""}
            {receipt.lga} LGA, Kwara State ({receipt.mode.replace("_", " ")})
          </p>

          <dl className="komb-surface mt-5 grid grid-cols-2 gap-4 p-4 text-xs sm:grid-cols-3">
            <div>
              <dt className="font-mono-tabular text-[10px] uppercase tracking-[0.1em] text-ink-3">Code / NAFDAC no</dt>
              <dd className="font-mono-tabular mt-1 font-semibold text-ink">{receipt.reg_no || "None"}</dd>
            </div>
            <div>
              <dt className="font-mono-tabular text-[10px] uppercase tracking-[0.1em] text-ink-3">Batch / Serial</dt>
              <dd className="font-mono-tabular mt-1 font-semibold text-ink">{receipt.batch || "None"}</dd>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <dt className="font-mono-tabular text-[10px] uppercase tracking-[0.1em] text-ink-3">Manufacturer</dt>
              <dd className="mt-1 font-semibold text-ink">{receipt.manufacturer || "Not recorded"}</dd>
            </div>
          </dl>

          {receipt.reasons.length > 0 && (
            <div className="komb-surface mt-4 p-4 text-xs">
              <p className="font-mono-tabular text-[10.5px] font-semibold uppercase tracking-[0.1em] text-ink-3">
                Triggered rules
              </p>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {receipt.reasons.map((code) => (
                  <span
                    key={code}
                    className="komb-inset font-mono-tabular px-2.5 py-1 text-[11px] font-medium text-ink"
                  >
                    {code}
                  </span>
                ))}
              </div>
            </div>
          )}

          <p className="mt-5 text-[11.5px] leading-relaxed text-ink-2">
            This receipt records what Komb checked against official NAFDAC alerts, blacklisted companies, Greenbook
            records, and deterministic code validators at the time shown. It is not a laboratory certificate of chemical purity.
          </p>
        </article>

        <div className="komb-no-print komb-surface flex flex-wrap items-center justify-between gap-3 p-4 text-xs">
          <div className="flex flex-wrap items-center gap-4 text-ink-2">
            <a href={`tel:${contacts.complaints_toll_free}`} className="inline-flex items-center gap-1.5 font-semibold text-ink hover:text-brand">
              <Phone className="h-3.5 w-3.5 text-brand" strokeWidth={1.6} />
              NAFDAC {contacts.complaints_toll_free}
            </a>
            <a href={`mailto:${contacts.sf_alert_email}`} className="inline-flex items-center gap-1.5 font-semibold text-ink hover:text-brand">
              <Mail className="h-3.5 w-3.5 text-brand" strokeWidth={1.6} />
              {contacts.sf_alert_email}
            </a>
          </div>
          <Link
            href={recheckParams.toString() ? `/scan?${recheckParams.toString()}` : "/scan"}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brand-fill px-4 font-semibold text-on-fill shadow-float hover:bg-brand-fill-hover"
          >
            Re-check this item
            <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.6} />
          </Link>
        </div>
      </main>
    </div>
  );
}
