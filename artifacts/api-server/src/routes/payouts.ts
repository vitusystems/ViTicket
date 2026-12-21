import { Router } from "express";
import { pool } from "@workspace/db";
import { GetOrganizerPayoutsResponse, RequestOrganizerPayoutBody, RequestOrganizerPayoutResponse } from "@workspace/api-zod";
import { fail } from "../lib/ticketing";
import { accountContext } from "../middlewares/account";
import { paymentConfig } from "../lib/nylonpay";
import { getOrganizerPayoutDestination, reconcileOrganizerPayouts, requestManualOrganizerPayout } from "../lib/organizer-payouts";
import { organizerSettlementBalances } from "../lib/ticket-settlements";

const router = Router();
router.use(accountContext);

router.get("/organizer/payouts", async (_req, res): Promise<void> => {
  if (res.locals.role !== "organizer") fail(403, "Organizer access is required to view payouts.");
  const owner = res.locals.owner as string;
  await reconcileOrganizerPayouts(owner);
  const [requests, balances, payments, destinationPhone] = await Promise.all([
    pool.query(
    "SELECT id,amount,currency,status,reference,created_at AS \"createdAt\",payout_mode AS mode FROM viticket_payout_requests WHERE organizer_id=$1 ORDER BY created_at DESC LIMIT 50",
    [owner],
    ),
    organizerSettlementBalances(owner),
    paymentConfig(),
    getOrganizerPayoutDestination(owner),
  ]);
  const manualWithdrawalEnabled = payments.configured && Boolean(destinationPhone);
  const message = !payments.configured
    ? "Mobile-money payouts are temporarily unavailable. Try again later."
    : destinationPhone
      ? "Automatic transfers continue when your eligible balance reaches UGX 5,000. Manual withdrawals use the same activation-fee phone number."
      : "Complete organizer verification to add the approved activation-fee number used for payouts.";
  res.json(GetOrganizerPayoutsResponse.parse({
    paidSales: balances.paidSales,
    available: balances.available,
    heldAmount: balances.heldAmount,
    currency: "UGX",
    requests: requests.rows.map((item) => ({
      ...item,
      createdAt: new Date(item.createdAt).toISOString(),
    })),
    enabled: payments.configured && Boolean(destinationPhone),
    message,
    destinationPhone,
    manualWithdrawalEnabled,
  }));
});

router.post("/organizer/payouts/request", async (req, res): Promise<void> => {
  if (res.locals.role !== "organizer") fail(403, "Organizer access is required to request a withdrawal.");
  RequestOrganizerPayoutBody.parse(req.body);
  const payout = await requestManualOrganizerPayout(res.locals.owner as string);
  res.status(201).json(RequestOrganizerPayoutResponse.parse(payout));
});

export default router;
