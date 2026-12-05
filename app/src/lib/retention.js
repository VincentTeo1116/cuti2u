// P2 (5 Dec 2026 assessment): data retention. The main Worker module may only export handlers, so this lives here.
// P2: retention. Runs once a day (wrangler.toml [triggers]). Usage logs and feedback older than 90 days go; expired links, sessions and
// sign-in states go as well (they are already unreadable, this just stops them piling up). Each step is separate so one failure does not stop the rest.
export const RETENTION_DAYS = 90;
export async function purgeOld(env) {
  const steps = [
    ["usage_log", `DELETE FROM usage_log WHERE ts < datetime('now','-${RETENTION_DAYS} days')`],
    ["feedback", `DELETE FROM feedback WHERE ts < datetime('now','-${RETENTION_DAYS} days')`],
    ["shares", "DELETE FROM shares WHERE expires_at < datetime('now')"],
    ["share_owners", "DELETE FROM share_owners WHERE share_id NOT IN (SELECT id FROM shares)"],
    ["trip_shares", "DELETE FROM trip_shares WHERE expires_at < datetime('now')"],
    ["sessions", "DELETE FROM sessions WHERE expires_at < datetime('now')"],
    ["oauth_tx", "DELETE FROM oauth_tx WHERE expires_at < datetime('now')"],
  ];
  const removed = {};
  for (const [name, sql] of steps) {
    try { removed[name] = (await env.DB.prepare(sql).run())?.meta?.changes ?? 0; } catch { removed[name] = "failed"; }
  }
  console.log(JSON.stringify({ level: "info", type: "retention", removed }));
  return removed;
}
