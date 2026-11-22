import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { getLivePresenceCounts, hashPresenceSessionId, recordPresenceHeartbeat } from "./presence";

process.env.SESSION_SECRET = "local-presence-test-secret";
const suffix = randomUUID();
const accounts = [`presence_test_a_${suffix}`, `presence_test_b_${suffix}`];
const sessions = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
const hashes = sessions.map(hashPresenceSessionId);

try {
  const baseline = await getLivePresenceCounts();
  await pool.query("INSERT INTO viticket_accounts(id,role) VALUES($1,'buyer'),($2,'buyer')", accounts);
  await recordPresenceHeartbeat(sessions[0], accounts[0]);
  await recordPresenceHeartbeat(sessions[1], accounts[0]);
  await recordPresenceHeartbeat(sessions[2], null);
  assert.deepEqual(await getLivePresenceCounts(), {
    accountsOnline: baseline.accountsOnline + 1,
    guestsOnline: baseline.guestsOnline + 1,
  });

  await recordPresenceHeartbeat(sessions[2], accounts[1]);
  assert.deepEqual(await getLivePresenceCounts(), {
    accountsOnline: baseline.accountsOnline + 2,
    guestsOnline: baseline.guestsOnline,
  });

  await recordPresenceHeartbeat(sessions[3], null);
  await pool.query(
    "UPDATE viticket_presence_sessions SET last_seen_at=NOW()-INTERVAL '3 minutes' WHERE session_hash=$1",
    [hashes[3]],
  );
  assert.deepEqual(await getLivePresenceCounts(), {
    accountsOnline: baseline.accountsOnline + 2,
    guestsOnline: baseline.guestsOnline,
  });
  process.stdout.write("PASS: live presence deduplicates signed-in accounts, updates guest sessions on sign-in, and excludes stale sessions.\n");
} finally {
  await pool.query("DELETE FROM viticket_presence_sessions WHERE session_hash=ANY($1::text[])", [hashes]);
  await pool.query("DELETE FROM viticket_accounts WHERE id=ANY($1::text[])", [accounts]);
  await pool.end();
}
