import { Router } from "express";
import { pool } from "@workspace/db";
import { GetOrganizerPayoutsResponse, RequestOrganizerPayoutBody } from "@workspace/api-zod";
import { fail } from "../lib/ticketing";

const router = Router();
const unavailableMessage = "Automatic organizer payouts are not connected yet. The organizer share is still calculated below.";

router.get("/organizer/payouts", async (_req, res): Promise<void> => {
  const [requests, sales, sent] = await Promise.all([
    pool.query(
    "SELECT id,amount,currency,status,reference,created_at AS \"createdAt\" FROM viticket_payout_requests WHERE organizer_id=$1 ORDER BY created_at DESC LIMIT 50",
    [res.locals.owner],
    ),
    pool.query<{ gross: string; fees: string }>(
      `SELECT
         COALESCE(SUM(GREATEST((o.data->>'subtotal')::integer-COALESCE((o.data->>'discount')::integer,0),0)),0)::text AS gross,
         COALESCE(SUM(COALESCE((o.data->>'fee')::integer,0)),0)::text AS fees
       FROM viticket_orders o
       JOIN viticket_events e ON e.id=o.event_id
       WHERE e.owner=$1 AND o.status='confirmed'
         AND COALESCE(NULLIF(o.data->'nylonpay'->>'transactionId',''),NULLIF(o.data->'marzpay'->>'transactionId','')) IS NOT NULL
         AND COALESCE(o.data->'nylonpay'->>'state',o.data->'marzpay'->>'state')='paid'`,
      [res.locals.owner],
    ),
    pool.query<{ amount: string }>(
      "SELECT COALESCE(SUM(amount),0)::text AS amount FROM viticket_payout_requests WHERE organizer_id=$1 AND status IN ('processing','paid')",
      [res.locals.owner],
    ),
  ]);
  const paidSales = Number(sales.rows[0]?.gross ?? 0);
  const systemFees = Number(sales.rows[0]?.fees ?? 0);
  const alreadySent = Number(sent.rows[0]?.amount ?? 0);
  res.json(GetOrganizerPayoutsResponse.parse({
    paidSales, available: Math.max(0, paidSales - systemFees - alreadySent), currency: "UGX", requests: requests.rows,
    enabled: false, message: unavailableMessage,
  }));
});

router.post("/organizer/payouts/request", async (req, res): Promise<void> => {
  RequestOrganizerPayoutBody.parse(req.body);
  // Fail closed: payout transfers have not been enabled in ViTicket.
  // Only verified payments are eligible for organizer payouts.
  return fail(503, unavailableMessage);
});

export default router;
