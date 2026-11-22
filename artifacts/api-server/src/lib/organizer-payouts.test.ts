import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { recordOrganizerPayoutUpdate } from "./organizer-payouts";
import type { NylonPaymentUpdate } from "./nylonpay";

const prefix = `nylon_payout_test_${randomUUID()}`;
const payouts = [
  { id: `${prefix}_paid`, organizerId: `${prefix}_paid_owner`, amount: 12000, reference: randomUUID() },
  { id: `${prefix}_failed`, organizerId: `${prefix}_failed_owner`, amount: 8000, reference: randomUUID() },
];

function update(
  item: typeof payouts[number],
  event: "successful" | "failed" | "processing",
  amount = item.amount,
): NylonPaymentUpdate {
  return {
    provider: "nylonpay",
    event: event === "successful" ? "transaction.successful" : event === "failed" ? "transaction.failed" : "transaction.processing",
    reference: item.reference,
    transactionId: `nylon-${randomUUID()}`,
    amount,
    currency: "UGX",
    status: event,
    type: "payout",
    mode: "test",
  };
}

try {
  for (const item of payouts) {
    await pool.query(
      `INSERT INTO viticket_payout_requests
       (id,organizer_id,amount,currency,phone,reference,status)
       VALUES($1,$2,$3,'UGX','+256700000000',$4,'processing')`,
      [item.id, item.organizerId, item.amount, item.reference],
    );
  }

  const paid = payouts[0];
  await assert.rejects(
    recordOrganizerPayoutUpdate(update(paid, "successful", paid.amount - 1)),
    (error: unknown) => (error as { status?: number }).status === 400,
    "a payout with the wrong amount must not be marked paid",
  );
  await recordOrganizerPayoutUpdate(update(paid, "processing"));
  await recordOrganizerPayoutUpdate(update(paid, "successful"));
  await recordOrganizerPayoutUpdate(update(paid, "successful"));
  const paidResult = await pool.query<{ status: string; provider_id: string }>(
    "SELECT status,provider_id FROM viticket_payout_requests WHERE id=$1",
    [paid.id],
  );
  assert.equal(paidResult.rows[0]?.status, "paid");
  assert.ok(paidResult.rows[0]?.provider_id);

  const failed = payouts[1];
  await recordOrganizerPayoutUpdate(update(failed, "failed"));
  const failedResult = await pool.query<{ status: string }>(
    "SELECT status FROM viticket_payout_requests WHERE id=$1",
    [failed.id],
  );
  assert.equal(failedResult.rows[0]?.status, "failed", "failed transfers must return to the available balance");
  process.stdout.write("PASS: organizer payouts reject amount mismatches and reconcile processing, success, duplicates and failure.\n");
} finally {
  await pool.query("DELETE FROM viticket_payout_requests WHERE id=ANY($1::text[])", [payouts.map(item => item.id)]);
  await pool.end();
}
