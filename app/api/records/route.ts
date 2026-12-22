import { NextRequest, NextResponse } from "next/server";
import seedData from "@/data/komb-seed-data.json";
import { approvedAlerts } from "@/lib/alert-watch";
import { searchGreenbookLive } from "@/lib/greenbook-live";
import { normalizeText } from "@/lib/verification-engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function matchesQuery(fields: Array<string | null | undefined>, q: string): boolean {
  if (!q) return true;
  const hay = normalizeText(fields.filter(Boolean).join(" "));
  const needle = normalizeText(q);
  if (!needle) return true;
  if (hay.includes(needle)) return true;
  const rawHay = fields.filter(Boolean).join(" ").toLowerCase();
  return rawHay.includes(q.trim().toLowerCase());
}

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get("q")?.trim() ?? "";
  const liveParam = req.nextUrl.searchParams.get("live");
  const shouldSearchLive = liveParam === "1" && q.length >= 2;

  const extraAlerts = await approvedAlerts();
  const allAlerts = [
    ...seedData.nafdac_alerts.map((a) => ({ ...a, origin: "verified_seed" as const })),
    ...extraAlerts.map((a) => ({ ...a, origin: "watcher_approved" as const })),
  ].sort((a, b) => b.date_issued.localeCompare(a.date_issued) || b.alert_id.localeCompare(a.alert_id));

  const alerts = allAlerts.filter((a) =>
    matchesQuery(
      [
        a.alert_id,
        a.product_name,
        a.active_ingredient,
        a.stated_manufacturer,
        ...a.fabricated_reg_numbers,
        ...a.cloned_reg_numbers,
        ...a.affected_batches,
        ...a.red_flags,
      ],
      q
    )
  );

  const blacklist = seedData.blacklisted_manufacturers.filter((b) =>
    matchesQuery([b.manufacturer_name, b.local_marketer, b.reason, b.date_listed], q)
  );

  const localRegistry = seedData.greenbook_registry.filter((g) =>
    matchesQuery(
      [g.nafdac_reg_no, g.product_name, g.active_ingredient, g.strength, g.manufacturer, ...(g.aliases ?? [])],
      q
    )
  );

  const liveRegistry = shouldSearchLive
    ? await searchGreenbookLive(q, 20)
    : { rows: [], total: 0, available: process.env.GREENBOOK_LIVE?.trim().toLowerCase() !== "off" };

  return NextResponse.json(
    {
      query: q,
      counts: {
        alerts: allAlerts.length,
        blacklist: seedData.blacklisted_manufacturers.length,
        local_registry: seedData.greenbook_registry.length,
      },
      alerts,
      blacklist,
      local_registry: localRegistry,
      live_registry: liveRegistry,
      nafdac_contacts: seedData.nafdac_contacts,
      timestamp: new Date().toISOString(),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
