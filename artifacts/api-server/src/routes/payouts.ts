import { Router } from "express";
import { pool } from "@workspace/db";
import { GetOrganizerPayoutsResponse, RequestOrganizerPayoutBody } from "@workspace/api-zod";
import { fail } from "../lib/ticketing";

const router = Router();
const unavailableMessage = "Payouts are paused until MarzPay confirms a live account with disbursement access. No funds have been transferred.";

router.get("/organizer/payouts", async (_req, res): Promise<void> => {
  const requests = await pool.query(
    "SELECT id,amount,currency,status,reference,created_at AS \"createdAt\" FROM viticket_payout_requests WHERE organizer_id=$1 ORDER BY created_at DESC LIMIT 50",
    [res.locals.owner],
  );
  res.json(GetOrganizerPayoutsResponse.parse({
    paidSales: 0, available: 0, currency: "UGX", requests: requests.rows,
    enabled: false, message: unavailableMessage,
  }));
});

router.post("/organizer/payouts/request", async (req, res): Promise<void> => {
  RequestOrganizerPayoutBody.parse(req.body);
  // Fail closed: current MarzPay credentials have not passed provider access checks,
  // and sandbox/demo sales are never eligible for organizer payouts.
  return fail(503, unavailableMessage);
});

export default router;
