import type { Metadata } from "next";
import { ReviewConsole } from "@/components/ReviewConsole";
import { agentTokenConfigured } from "@/lib/agent-auth";
import { alertQueueStatus } from "@/lib/alert-watch";
import { hasDatabase } from "@/lib/db";
import { countSafetyReports } from "@/lib/reports";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Review Queue",
  description:
    "Human-in-the-loop review console for the NAFDAC alert watcher agent and submitted Kwara safety reports.",
  robots: { index: false, follow: false },
};

export default async function ReviewPage() {
  const dbConfigured = hasDatabase();
  const authConfigured = agentTokenConfigured();
  const [queue, reportsSummary] = dbConfigured
    ? await Promise.all([
        alertQueueStatus().catch(() => null),
        countSafetyReports().catch(() => ({ total: 0, open: 0 })),
      ])
    : [null, { total: 0, open: 0 }];

  return (
    <ReviewConsole
      databaseConfigured={dbConfigured}
      authConfigured={authConfigured}
      initialQueue={queue}
      initialReportsSummary={reportsSummary}
    />
  );
}
