import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { approvedAlerts } from "@/lib/alert-watch";
import { clientIp } from "@/lib/client-ip";
import { liveRegistryContext } from "@/lib/greenbook-live";
import { checkVisionRateLimit } from "@/lib/rate-limit";
import { ManualPackSchema, type VerdictLevel } from "@/lib/schemas";
import { packFromTypedEntry } from "@/lib/typed-pack";
import { verifyProductPack } from "@/lib/verification-engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const BatchPackItemSchema = ManualPackSchema.extend({
  quantity: z.number().int().min(1).max(100_000).optional(),
});

const LIVE_LOOKUP_CONCURRENCY = 8;

async function liveContextsFor(regNos: Array<string | null>) {
  const unique = [...new Set(regNos.filter((r): r is string => Boolean(r)))];
  const contexts = new Map<string, Awaited<ReturnType<typeof liveRegistryContext>>>();
  for (let i = 0; i < unique.length; i += LIVE_LOOKUP_CONCURRENCY) {
    const slice = unique.slice(i, i + LIVE_LOOKUP_CONCURRENCY);
    const results = await Promise.all(slice.map((r) => liveRegistryContext(r)));
    slice.forEach((r, j) => contexts.set(r, results[j]));
  }
  return contexts;
}

const PharmacyBatchSchema = z.object({
  lga: z.string().min(1).max(80).default("Ilorin South"),
  supplier: z.string().max(160).optional(),
  items: z.array(BatchPackItemSchema).min(1).max(100),
});

export async function POST(req: NextRequest) {
  const startedAt = performance.now();
  const limit = await checkVisionRateLimit(`batch:${clientIp(req)}`, Date.now(), 10);
  if (!limit.allowed) {
    return NextResponse.json(
      { error_code: "RATE_LIMITED", message: "Too many stock checks from this network. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(limit.retry_after_seconds) } }
    );
  }
  const parsed = PharmacyBatchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      {
        error_code: "INVALID_REQUEST",
        message: "Provide lga and 1 to 100 product carton entries.",
        issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      },
      { status: 400 }
    );
  }

  const extraAlerts = await approvedAlerts();
  const { lga, supplier, items } = parsed.data;
  const counts: Record<VerdictLevel, number> = {
    STOP_DO_NOT_TAKE: 0,
    CAUTION_CHECK_FURTHER: 0,
    INCOMPLETE_PHOTO: 0,
    NO_ALERT_VERIFY_MAS: 0,
  };

  const packs = items.map((item) => packFromTypedEntry(item));
  const liveContexts = await liveContextsFor(packs.map((p) => p.nafdac_reg_no));

  const results = items.map((item, index) => {
    const pack = packs[index];
    const verification = verifyProductPack(pack, {
      lga,
      extra_alerts: extraAlerts,
      ...(pack.nafdac_reg_no ? liveContexts.get(pack.nafdac_reg_no) : {}),
    });
    counts[verification.verdict] += 1;
    const topFinding =
      verification.findings.find((f) => f.severity === "CRITICAL") ??
      verification.findings.find((f) => f.severity === "WARNING") ??
      verification.findings[0] ??
      null;

    return {
      row_index: index + 1,
      quantity: item.quantity ?? 1,
      product_category: verification.product_category ?? "medicine",
      product_name: pack.product_name || "Unnamed product",
      nafdac_reg_no: pack.nafdac_reg_no,
      barcode_gtin: pack.barcode_gtin,
      son_cert_no: pack.son_cert_no,
      batch_no: pack.batch_no,
      exp_date: pack.exp_date,
      stated_manufacturer: pack.stated_manufacturer,
      verdict: verification.verdict,
      headline: verification.headline,
      top_finding_code: topFinding?.code ?? null,
      top_finding_title: topFinding?.title ?? null,
      greenbook_match: verification.greenbook_comparison?.match ?? null,
      official_owner: verification.greenbook_comparison
        ? `${verification.greenbook_comparison.official_product} (${verification.greenbook_comparison.official_manufacturer})`
        : null,
    };
  });

  const elapsedMs = Math.max(1, Math.round(performance.now() - startedAt));
  return NextResponse.json({
    batch_id: `KMB-STK-${randomBytes(3).toString("hex").toUpperCase()}`,
    checked_at: new Date().toISOString(),
    lga,
    supplier: supplier?.trim() || null,
    elapsed_ms: elapsedMs,
    summary: {
      total: results.length,
      quarantine: counts.STOP_DO_NOT_TAKE,
      inspect: counts.CAUTION_CHECK_FURTHER,
      no_warning: counts.NO_ALERT_VERIFY_MAS,
      incomplete: counts.INCOMPLETE_PHOTO,
    },
    results,
  });
}
