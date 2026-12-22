"use client";

import Link from "next/link";
import { ArrowRight, Bot } from "lucide-react";
import { useAgentActivity } from "@/lib/client-stores";

function ago(iso: string): string {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  return hours < 48 ? `${hours} h ago` : `${Math.round(hours / 24)} days ago`;
}

export function AgentActivity() {
  const { loaded, agent } = useAgentActivity();
  const insights = agent?.checks ?? null;
  if (loaded && !agent) return null;

  const pendingItems = agent?.items.filter((i) => i.status === "pending").slice(0, 3) ?? [];
  const topLga = insights?.top_lga;

  return (
    <section id="agents" aria-labelledby="agents-heading" className="border-b border-line p-4" data-testid="agent-activity">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-tint text-brand">
            <Bot className="h-3.5 w-3.5" strokeWidth={1.5} />
          </span>
          <div className="min-w-0">
            <h2 id="agents-heading" className="text-[13px] font-semibold text-ink">
              NAFDAC watcher
            </h2>
            <p className="text-[11px] text-ink-3">Live alerts &amp; weekly checks</p>
          </div>
        </div>
        <Link
          href="/review"
          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-line-strong bg-card px-2 py-1 text-[11px] font-medium text-brand hover:border-brand"
        >
          Review
          <ArrowRight className="h-3 w-3" strokeWidth={1.5} />
        </Link>
      </div>

      {!loaded ? (
        <p className="mt-3 text-[11.5px] text-ink-3">Loading...</p>
      ) : (
        <ul className="mt-3 space-y-2.5 text-[11.5px] leading-snug text-ink-2">
          {agent && (
            <li>
              <p className="font-medium text-ink">Alert queue</p>
              <p>
                {agent.last_run
                  ? `Checked NAFDAC ${ago(agent.last_run.ran_at)} (${agent.last_run.listed} notices this year).`
                  : "Checks NAFDAC alerts every 6 hours."}{" "}
                {agent.pending} pending review, {agent.approved} approved.
              </p>
              {pendingItems.length > 0 && (
                <ul className="mt-1 space-y-0.5 font-mono-tabular text-[10.5px] text-ink-3">
                  {pendingItems.map((i) => (
                    <li key={i.alert_id} className="truncate">
                      {i.alert_id} · {i.record.product_name}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          )}
          {insights && (
            <li>
              <p className="font-medium text-ink">Checks this week</p>
              <p>
                {insights.total_checks} checks
                {topLga ? `, most in ${topLga.lga} (${topLga.checks})` : ""}.{" "}
                {agent?.reports_summary && agent.reports_summary.open > 0
                  ? `${agent.reports_summary.open} open safety reports.`
                  : "Every check feeds the Kwara LGA radar."}
              </p>
            </li>
          )}
        </ul>
      )}
    </section>
  );
}
