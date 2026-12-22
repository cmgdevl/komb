import type { Metadata } from "next";
import seedData from "@/data/komb-seed-data.json";
import { RecordsDirectory } from "@/components/RecordsDirectory";
import { approvedAlerts } from "@/lib/alert-watch";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "NAFDAC Records",
  description:
    "Search verified NAFDAC public alerts, blacklisted pharmaceutical companies, MAS SMS shortcodes, and the live NAFDAC Greenbook registry.",
};

export default async function AlertsPage() {
  const extra = await approvedAlerts();
  const alerts = [
    ...seedData.nafdac_alerts.map((a) => ({ ...a, origin: "verified_seed" as const })),
    ...extra.map((a) => ({ ...a, origin: "watcher_approved" as const })),
  ].sort((a, b) => b.date_issued.localeCompare(a.date_issued) || b.alert_id.localeCompare(a.alert_id));

  return (
    <RecordsDirectory
      initialAlerts={alerts}
      blacklist={seedData.blacklisted_manufacturers}
      localRegistry={seedData.greenbook_registry}
      masVendors={seedData.mas_vendors}
      nafdacContacts={seedData.nafdac_contacts}
      greenbookLiveEnabled={process.env.GREENBOOK_LIVE?.trim().toLowerCase() !== "off"}
    />
  );
}
