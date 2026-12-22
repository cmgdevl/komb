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
            <Bot className="h-4 w-4" strokeWidth={1.5} />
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
          className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-line-strong bg-card px-2.5 text-[11px] font-medium text-brand transition-colors hover:border-brand"
        >
          Review
          <ArrowRight className="h-3 w-3" strokeWidth={1.5} />
        </Link>
      </div>

      {!loaded ? (
        <div className="mt-3 space-y-2" aria-busy="true">
          <div className="h-3 w-3/4 rounded bg-raised" />
          <div className="h-3 w-1/2 rounded bg-raised" />
        </div>
      ) : (
        <ul className="mt-3 space-y-2.5 text-[11.5px] leading-snug text-ink-2">
          {agent && (
            <li>
              <p className="font-medium text-ink">Alert queue</p>
              <p className="mt-0.5">
                {agent.last_run
                  ? `Checked NAFDAC ${ago(agent.last_run.ran_at)} (${agent.last_run.listed} notices).`
                  : "Checks NAFDAC alerts every 6 hours."}{" "}
                <span className="font-medium text-ink">{agent.pending}</span> pending,{" "}
                <span className="font-medium text-ink">{agent.approved}</span> approved.
              </p>
              {pendingItems.length > 0 && (
                <ul className="mt-1.5 space-y-1 font-mono-tabular text-[10.5px] text-ink-3">
                  {pendingItems.map((i) => (
                    <li key={i.alert_id} className="truncate rounded-md bg-card/70 px-2 py-1 ring-1 ring-line/60">
                      <span className="font-medium text-ink-2">{i.alert_id}</span> · {i.record.product_name}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          )}
          {insights && (
            <li>
              <p className="font-medium text-ink">Checks this week</p>
              <p className="mt-0.5">
                {insights.total_checks} {insights.total_checks === 1 ? "check" : "checks"}
                {topLga ? `, most in ${topLga.lga} (${topLga.checks})` : ""}.{" "}
                {agent?.reports_summary && agent.reports_summary.open > 0
                  ? `${agent.reports_summary.open} open ${agent.reports_summary.open === 1 ? "report" : "reports"}.`
                  : "Feeds the Kwara LGA radar."}
              </p>
            </li>
          )}
        </ul>
      )}
    </section>
  );
}
