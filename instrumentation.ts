// Starts the alert watcher agent on a long-running server (Railway): first run a
// minute after start, then every 6 hours. Needs DATABASE_URL; ALERT_WATCH=off turns it off.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (!process.env.DATABASE_URL?.trim() || process.env.ALERT_WATCH?.trim().toLowerCase() === "off") return;
  const { runAlertWatch } = await import("./lib/alert-watch");
  const run = () =>
    runAlertWatch()
      .then((r) => console.log(`[alert-watch] listed ${r.listed}, new ${r.new_found}, queued ${r.queued.map((q) => q.alert_id).join(", ") || "none"}`))
      .catch((err) => console.error("[alert-watch] run failed", err instanceof Error ? err.message : err));
  setTimeout(run, 60_000).unref();
  setInterval(run, 6 * 60 * 60 * 1000).unref();
}
