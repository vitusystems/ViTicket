import { Router } from "express";
import { pool } from "@workspace/db";
import { GetOrganizerPayoutsResponse, RequestOrganizerPayoutBody } from "@workspace/api-zod";
import { fail } from "../lib/ticketing";
import { paymentConfig } from "../lib/nylonpay";
import { reconcileOrganizerPayouts } from "../lib/organizer-payouts";
import { organizerSettlementBalances } from "../lib/ticket-settlements";

const router = Router();

router.get("/organizer/payouts", async (_req, res): Promise<void> => {
  await reconcileOrganizerPayouts(res.locals.owner);
  const [requests, balances] = await Promise.all([
    pool.query(
    "SELECT id,amount,currency,status,reference,created_at AS \"createdAt\" FROM viticket_payout_requests WHERE organizer_id=$1 ORDER BY created_at DESC LIMIT 50",
    [res.locals.owner],
    ),
    organizerSettlementBalances(res.locals.owner),
  ]);
  const payments = await paymentConfig();
  const message = payments.configured
    ? "Your verified mobile-money account receives automatic transfers after your accrued share reaches UGX 5,000. Smaller balances carry forward."
    : payments.message;
  res.json(GetOrganizerPayoutsResponse.parse({
    paidSales: balances.paidSales,
    available: balances.available,
    heldAmount: balances.heldAmount,
    currency: "UGX",
    requests: requests.rows,
    enabled: payments.configured, message,
  }));
});

router.post("/organizer/payouts/request", async (req, res): Promise<void> => {
  RequestOrganizerPayoutBody.parse(req.body);
  return fail(409, "Organizer payouts are automatic. Eligible balances are transferred after recipient verification and when the UGX 5,000 minimum is reached.");
});

export default router;
