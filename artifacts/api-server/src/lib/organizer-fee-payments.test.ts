import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { recordOrganizerFeePaymentUpdate } from "./organizer-fee-payments";
import type { NylonPaymentUpdate } from "./nylonpay";

const prefix = `nylon_fee_test_${randomUUID()}`;
const cases = [
  { applicationId: `${prefix}_paid_app`, owner: `${prefix}_paid_owner`, amount: 6000, reference: randomUUID() },
  { applicationId: `${prefix}_cancel_app`, owner: `${prefix}_cancel_owner`, amount: 8000, reference: randomUUID() },
];
const paymentIds = cases.map(() => randomUUID());

function event(
  item: typeof cases[number],
  outcome: "successful" | "cancelled",
  amount = item.amount,
): NylonPaymentUpdate {
  return {
    provider: "nylonpay",
    event: outcome === "successful" ? "transaction.successful" : "transaction.cancelled",
    reference: item.reference,
    transactionId: `nylon-${randomUUID()}`,
    amount,
    currency: "UGX",
    status: outcome,
    type: "collection",
    mode: "test",
    failureReason: outcome === "cancelled" ? "Buyer cancelled the mobile-money prompt." : null,
  };
}

try {
  for (let index = 0; index < cases.length; index += 1) {
    const item = cases[index];
    await pool.query(
      `INSERT INTO viticket_organizer_applications
       (id,owner,status,fee_status,fee_amount,payment_reference,data)
       VALUES($1,$2,'pending_payment','pending',$3,$4,'{}'::jsonb)`,
      [item.applicationId, item.owner, item.amount, item.reference],
    );
    await pool.query(
      `INSERT INTO viticket_organizer_fee_payments(id,application_id,reference,status,amount)
       VALUES($1,$2,$3,'pending',$4)`,
      [paymentIds[index], item.applicationId, item.reference, item.amount],
    );
  }

  const paid = cases[0];
  await assert.rejects(
    recordOrganizerFeePaymentUpdate(event(paid, "successful", paid.amount - 1)),
    (error: unknown) => (error as { status?: number }).status === 409,
    "an amount mismatch must not activate an organizer",
  );
  assert.equal(await recordOrganizerFeePaymentUpdate(event(paid, "successful")), true);
  assert.equal(await recordOrganizerFeePaymentUpdate(event(paid, "successful")), true, "duplicate success is idempotent");
  const paidState = await pool.query<{ status: string; fee_status: string; payment_status: string }>(
    `SELECT a.status,a.fee_status,p.status AS payment_status
     FROM viticket_organizer_applications a
     JOIN viticket_organizer_fee_payments p ON p.application_id=a.id
     WHERE a.id=$1`,
    [paid.applicationId],
  );
  assert.deepEqual(paidState.rows[0], {
    status: "pending_review",
    fee_status: "paid",
    payment_status: "paid",
  });

  const cancelled = cases[1];
  await recordOrganizerFeePaymentUpdate(event(cancelled, "cancelled"));
  const cancelledState = await pool.query<{ payment_reference: string | null; payment_status: string; failure_reason: string | null }>(
    `SELECT a.payment_reference,p.status AS payment_status,p.failure_reason
     FROM viticket_organizer_applications a
     JOIN viticket_organizer_fee_payments p ON p.application_id=a.id
     WHERE a.id=$1`,
    [cancelled.applicationId],
  );
  assert.deepEqual(cancelledState.rows[0], {
    payment_reference: null,
    payment_status: "cancelled",
    failure_reason: "Buyer cancelled the mobile-money prompt.",
  });
  process.stdout.write("PASS: organizer fee payments reject mismatches, activate only after verified success, and handle duplicates/cancellation.\n");
} finally {
  await pool.query("DELETE FROM viticket_organizer_fee_payments WHERE application_id=ANY($1::text[])", [cases.map(item => item.applicationId)]);
  await pool.query("DELETE FROM viticket_organizer_applications WHERE id=ANY($1::text[])", [cases.map(item => item.applicationId)]);
  await pool.end();
}
