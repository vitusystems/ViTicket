import { Router } from "express";
import { pool } from "@workspace/db";
import { GetOrganizerPayoutsResponse, RequestOrganizerPayoutBody } from "@workspace/api-zod";
import { fail } from "../lib/ticketing";
import { paymentConfig } from "../lib/nylonpay";
import { reconcileOrganizerPayouts } from "../lib/organizer-payouts";

const router = Router();

router.get("/organizer/payouts", async (_req, res): Promise<void> => {
  await reconcileOrganizerPayouts(res.locals.owner);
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
  const payments = await paymentConfig();
  const message = payments.configured
    ? "Nylon Pay verifies the primary mobile-money account name and automatically transfers accrued organizer shares from UGX 5,000. Smaller balances carry forward."
    : payments.message;
  res.json(GetOrganizerPayoutsResponse.parse({
    paidSales, available: Math.max(0, paidSales - systemFees - alreadySent), currency: "UGX", requests: requests.rows,
    enabled: payments.configured, message,
  }));
});

router.post("/organizer/payouts/request", async (req, res): Promise<void> => {
  RequestOrganizerPayoutBody.parse(req.body);
  return fail(409, "Organizer payouts are automatic. Nylon Pay transfers eligible balances after recipient verification and when the UGX 5,000 minimum is reached.");
});

export default router;
