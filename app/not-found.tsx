import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { KombLens } from "@/components/KombLens";

export default function NotFound() {
  return (
    <div className="komb-grade flex min-h-dvh flex-col text-ink">
      <AppHeader />
      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col items-center justify-center px-4 py-12 text-center">
        <div className="w-20">
          <KombLens />
        </div>
        <p className="font-mono-tabular mt-4 text-xs font-medium text-brand">404</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-[-0.02em] text-ink">Page not found</h1>
        <p className="mt-2 text-xs leading-relaxed text-ink-2 sm:text-sm">
          That link does not match a Komb page or saved verification receipt.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          <Link
            href="/scan"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-brand-fill px-4 text-xs font-medium text-on-fill transition-colors hover:bg-brand-fill-hover"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
            Back to product scanner
          </Link>
          <Link
            href="/alerts"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-line-strong bg-card px-4 text-xs font-medium text-ink transition-colors hover:border-brand"
          >
            <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.5} />
            Browse NAFDAC records
          </Link>
        </div>
      </main>
    </div>
  );
}
