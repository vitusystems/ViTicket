import { Router } from "express";
import { SyncOfflineCheckInsBody, SyncOfflineCheckInsResponse } from "@workspace/api-zod";
import { pool } from "@workspace/db";
import { checkIn, fail, getOfflineManifest, TicketingError } from "../lib/ticketing";
import { attemptAutomaticOrganizerPayout } from "../lib/organizer-payouts";
import { logger } from "../lib/logger";

const router = Router();
router.get("/offline/manifest", async (req, res): Promise<void> => {
  const eventId = typeof req.query.eventId === "string" ? req.query.eventId : "";
  const gate = typeof req.query.gate === "string" ? req.query.gate : "";
  if (!eventId) fail(400, "Choose an event.");
  res.json(await getOfflineManifest(res.locals.owner, eventId, gate));
});
router.post("/offline/check-ins/sync", async (req, res): Promise<void> => {
  const input = SyncOfflineCheckInsBody.parse(req.body);
  const results = [];
  for (const scan of input.scans) {
    try {
      const ticket = await checkIn(res.locals.owner, {
        eventId: input.eventId, gate: input.gate, code: scan.code, scanId: scan.id,
      });
      await pool.query(
        "INSERT INTO viticket_offline_checkins(id,event_id,gate,scanner_id,scan_code,result,scanned_at) VALUES($1,$2,$3,$4,$5,'accepted',$6) ON CONFLICT(id) DO NOTHING",
        [scan.id, input.eventId, input.gate, res.locals.owner, scan.code, scan.scannedAt.toISOString()],
      );
      results.push({ id: scan.id, ok: true, code: scan.code, message: "Checked in.", attendeeName: ticket.attendeeName, attendeeEmail: ticket.attendeeEmail, identityVerified: !!ticket.identityVerified });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not verify this scan.";
      if (!(error instanceof TicketingError)) throw error;
      results.push({ id: scan.id, ok: false, code: scan.code, message, identityVerified: false });
      await pool.query(
        "INSERT INTO viticket_offline_checkins(id,event_id,gate,scanner_id,scan_code,result,scanned_at) VALUES($1,$2,$3,$4,$5,'conflict',$6) ON CONFLICT(id) DO NOTHING",
        [scan.id, input.eventId, input.gate, res.locals.owner, scan.code, scan.scannedAt.toISOString()],
      );
    }
  }
  if (results.some(result => result.ok)) {
    const event = await pool.query<{ owner: string | null }>("SELECT owner FROM viticket_events WHERE id=$1", [input.eventId]);
    const organizerId = event.rows[0]?.owner;
    if (organizerId) {
      void attemptAutomaticOrganizerPayout(organizerId).catch(error => {
        logger.warn({ err: error, eventId: input.eventId }, "Offline check-in settlement needs reconciliation");
      });
    }
  }
  res.json(SyncOfflineCheckInsResponse.parse(results));
});
export default router;
