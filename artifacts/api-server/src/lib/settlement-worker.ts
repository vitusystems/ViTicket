import { pool } from "@workspace/db";
import { logger } from "./logger";
import { attemptAutomaticOrganizerPayout } from "./organizer-payouts";
import { backfillLegacyTicketSettlements, promoteMatureNoShows } from "./ticket-settlements";
import { attemptDueTicketRefunds, reconcileTicketRefundPayouts } from "./ticket-refund-payouts";

const WORKER_LOCK = "viticket-ticket-settlement-worker";
const INTERVAL_MS = 60_000;
let timer: NodeJS.Timeout | undefined;
let running = false;

async function runSettlementCycle() {
  if (running) return;
  running = true;
  try {
    const lockClient = await pool.connect();
    let locked = false;
    try {
      const lock = await lockClient.query<{ locked: boolean }>(
        "SELECT pg_try_advisory_lock(hashtext($1)) AS locked",
        [WORKER_LOCK],
      );
      locked = lock.rows[0]?.locked === true;
      if (!locked) return;

      await backfillLegacyTicketSettlements();
      await promoteMatureNoShows();
      await reconcileTicketRefundPayouts();
      await attemptDueTicketRefunds();

      const organizers = await pool.query<{ organizer_id: string }>(
        `SELECT DISTINCT organizer_id
         FROM viticket_ticket_settlements
         WHERE status='organizer_eligible' AND (payout_retry_at IS NULL OR payout_retry_at<=NOW())
         ORDER BY organizer_id LIMIT 100`,
      );
      for (const row of organizers.rows) {
        await attemptAutomaticOrganizerPayout(row.organizer_id);
      }
    } finally {
      if (locked) {
        await lockClient.query("SELECT pg_advisory_unlock(hashtext($1))", [WORKER_LOCK]).catch(error => {
          logger.error({ err: error }, "Ticket settlement worker lock could not be released");
        });
      }
      lockClient.release();
    }
  } catch (error) {
    logger.error({ err: error }, "Ticket settlement cycle failed; held funds remain reserved");
  } finally {
    running = false;
  }
}

export async function startTicketSettlementWorker() {
  if (timer) return;
  timer = setInterval(() => {
    void runSettlementCycle();
  }, INTERVAL_MS);
  timer.unref();
  void runSettlementCycle();
}
