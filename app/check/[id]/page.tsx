import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { VerificationReceipt } from "@/components/VerificationReceipt";
import { hasDatabase } from "@/lib/db";
import { getLookupByScanId } from "@/lib/lookups";
import seedData from "@/data/komb-seed-data.json";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  return {
    title: `Verification ${id.toUpperCase()}`,
    description: `Komb verification receipt ${id.toUpperCase()} checked against NAFDAC alerts, blacklist, and Greenbook.`,
    robots: { index: false, follow: false },
  };
}

export default async function CheckReceiptPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const receipt = await getLookupByScanId(id);

  if (!receipt) {
    return (
      <div className="komb-grade flex min-h-dvh flex-col text-ink">
        <AppHeader />
        <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center px-4 py-12 text-center">
          <p className="font-mono-tabular text-xs font-semibold text-brand">{id.toUpperCase()}</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-[-0.02em] text-ink">Receipt not found</h1>
          <p className="mt-2 text-xs leading-relaxed text-ink-2 sm:text-sm">
            {hasDatabase()
              ? "No server-logged check matched this scan ID. Offline local checks stay on the original device."
              : "Shareable receipts require a connected Postgres database (DATABASE_URL)."}
          </p>
          <Link
            href="/"
            className="mt-6 inline-flex h-10 items-center gap-1.5 rounded-xl bg-brand-fill px-4 text-xs font-medium text-on-fill hover:bg-brand-fill-hover"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
            Check a medicine pack
          </Link>
        </main>
      </div>
    );
  }

  return <VerificationReceipt receipt={receipt} contacts={seedData.nafdac_contacts} />;
}
