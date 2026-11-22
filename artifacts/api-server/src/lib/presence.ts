import { createHmac } from "node:crypto";
import { pool } from "@workspace/db";
import { fail } from "./ticketing";

export const PRESENCE_TTL_SECONDS = 120;
const CLEANUP_INTERVAL_MS = 30_000;
let lastCleanupAt = 0;

export function hashPresenceSessionId(sessionId: string) {
  const secret = process.env.SESSION_SECRET;
  if (!secret) fail(503, "Live presence is not configured.");
  return createHmac("sha256", secret)
    .update("viticket-presence-v1:")
    .update(sessionId)
    .digest("hex");
}

export async function removeExpiredPresenceSessions() {
  const now = Date.now();
  if (now - lastCleanupAt < CLEANUP_INTERVAL_MS) return;
  await pool.query(
    `DELETE FROM viticket_presence_sessions
     WHERE last_seen_at < NOW() - ($1::integer * INTERVAL '1 second')`,
    [PRESENCE_TTL_SECONDS],
  );
  lastCleanupAt = now;
}

export async function recordPresenceHeartbeat(sessionId: string, accountId: string | null) {
  const sessionHash = hashPresenceSessionId(sessionId);
  await removeExpiredPresenceSessions();
  await pool.query(
    `INSERT INTO viticket_presence_sessions(session_hash,account_id,last_seen_at)
     VALUES($1,$2,NOW())
     ON CONFLICT(session_hash) DO UPDATE
       SET account_id=EXCLUDED.account_id,last_seen_at=NOW()`,
    [sessionHash, accountId],
  );
}

export async function getLivePresenceCounts() {
  await removeExpiredPresenceSessions();
  const result = await pool.query<{ accountsOnline: number; guestsOnline: number }>(
    `SELECT
       COUNT(DISTINCT account_id) FILTER (WHERE account_id IS NOT NULL)::integer AS "accountsOnline",
       COUNT(*) FILTER (WHERE account_id IS NULL)::integer AS "guestsOnline"
     FROM viticket_presence_sessions
     WHERE last_seen_at >= NOW() - ($1::integer * INTERVAL '1 second')`,
    [PRESENCE_TTL_SECONDS],
  );
  return {
    accountsOnline: Number(result.rows[0]?.accountsOnline ?? 0),
    guestsOnline: Number(result.rows[0]?.guestsOnline ?? 0),
  };
}
