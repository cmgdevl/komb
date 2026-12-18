import { NextResponse } from "next/server";
import { listActiveRadarItems } from "@/lib/radar-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const feed = await listActiveRadarItems();
  return NextResponse.json({
    backend: feed.backend,
    window_hours: 48,
    threshold: 3,
    active_clusters: feed.items.filter((i) => i.cluster_active).length,
    total_tracked_batches: feed.items.length,
    items: feed.items,
    timestamp: new Date().toISOString(),
  });
}
