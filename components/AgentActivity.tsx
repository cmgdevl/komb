"use client";

import { useSyncExternalStore } from "react";
import { Bot } from "lucide-react";

// What Komb's agents have been doing, from the live server: the alert watcher's
// last run and review queue, and what people checked this week. Fetched once per
// page load through a small external store (no effects).

interface AgentStatus {
  pending: number;
  approved: number;
  not_medicine: number;
  last_run: { ran_at: string; listed: number; new_found: number } | null;
  items: Array<{ alert_id: string; status: string; record: { product_name: string } }>;
}
interface Insights {
  total_checks: number;
  real_checks: number;
  by_lga: Array<{ lga: string; checks: number; flagged: number }>;
}
type Snapshot = { agent: AgentStatus | null; insights: Insights | null } | null;

let snapshot: Snapshot = null;
let started = false;
const listeners = new Set<() => void>();

const getJson = <T,>(url: string): Promise<T | null> =>
  fetch(url, { cache: "no-store" })
    .then((r) => (r.ok ? (r.json() as Promise<T>) : null))
    .catch(() => null);

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  if (!started) {
    started = true;
    Promise.all([getJson<AgentStatus>("/api/agent/alerts"), getJson<Insights>("/api/insights")]).then(([agent, insights]) => {
      snapshot = { agent, insights };
      for (const l of listeners) l();
    });
  }
  return () => {
    listeners.delete(onChange);
  };
}

function ago(iso: string): string {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  return hours < 48 ? `${hours} h ago` : `${Math.round(hours / 24)} days ago`;
}

export function AgentActivity() {
  const data = useSyncExternalStore(subscribe, () => snapshot, () => null);
  const agent = data?.agent ?? null;
  const insights = data?.insights ?? null;
  if (data && !agent && !insights) return null;

  const pendingItems = agent?.items.filter((i) => i.status === "pending").slice(0, 3) ?? [];
  const topLga = insights?.by_lga[0];

  return (
    <section id="agents" aria-labelledby="agents-heading" className="border-b border-line p-4" data-testid="agent-activity">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-tint text-brand">
          <Bot className="h-3.5 w-3.5" strokeWidth={1.5} />
        </span>
        <div className="min-w-0">
          <h2 id="agents-heading" className="text-[13px] font-semibold text-ink">
            Agents at work
          </h2>
          <p className="text-[11px] text-ink-3">Live from the Komb server</p>
        </div>
      </div>

      {!data ? (
        <p className="mt-3 text-[11.5px] text-ink-3">Loading…</p>
      ) : (
        <ul className="mt-3 space-y-2.5 text-[11.5px] leading-snug text-ink-2">
          {agent && (
            <li>
              <p className="font-medium text-ink">NAFDAC alert watcher</p>
              <p>
                {agent.last_run
                  ? `Read NAFDAC's alert page ${ago(agent.last_run.ran_at)}: ${agent.last_run.listed} alerts this year.`
                  : "Reads NAFDAC's alert page every 6 hours."}{" "}
                {agent.pending} waiting for review, {agent.approved} approved, {agent.not_medicine} set aside as not about medicines.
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
                {insights.total_checks} checks ({insights.real_checks} on real packs)
                {topLga ? `, most in ${topLga.lga} (${topLga.checks})` : ""}. Each one feeds the LGA radar.
              </p>
            </li>
          )}
        </ul>
      )}
    </section>
  );
}
