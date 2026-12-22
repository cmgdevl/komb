import type { Metadata } from "next";
import seedData from "@/data/komb-seed-data.json";
import { RadarDashboard } from "@/components/RadarDashboard";
import { hasDatabase } from "@/lib/db";
import { lookupInsights } from "@/lib/lookups";
import { listActiveRadarItems } from "@/lib/radar-store";
import { countActiveSubscriptions } from "@/lib/subscriptions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Kwara LGA Radar",
  description:
    "Live 48-hour counterfeit batch cluster surveillance, LGA alert watchlist subscriptions, and weekly medicine check insights across all 16 Kwara State LGAs.",
};

export default async function RadarPage() {
  const insightsProtected = Boolean(process.env.INSIGHTS_TOKEN?.trim());
  const dbConfigured = hasDatabase();

  const [radar, initialInsights, activeSubscribers] = await Promise.all([
    listActiveRadarItems().catch(() => ({ backend: "local_file" as const, items: [] })),
    !insightsProtected && dbConfigured ? lookupInsights(7).catch(() => null) : Promise.resolve(null),
    dbConfigured ? countActiveSubscriptions() : Promise.resolve(0),
  ]);

  return (
    <RadarDashboard
      kwaraLgas={seedData.kwara_lgas}
      initialRadar={{
        backend: radar.backend,
        active_clusters: radar.items.filter((i) => i.cluster_active).length,
        total_tracked_batches: radar.items.length,
        items: radar.items,
        timestamp: new Date().toISOString(),
      }}
      initialInsights={initialInsights}
      initialSubscriberCount={activeSubscribers}
      insightsProtected={insightsProtected}
      databaseConfigured={dbConfigured}
    />
  );
}
