import { pool } from "@workspace/db";
import { fail } from "./ticketing";
import type { NylonPaymentUpdate } from "./nylonpay";

const terminalStates = new Set(["paid", "failed", "cancelled"]);

export async function failOrganizerFeePayment(reference: string, failureReason = "The mobile-money payment request failed to start."): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query<{ id: string; applicationId: string }>(
      `SELECT p.id,p.application_id AS "applicationId"
       FROM viticket_organizer_fee_payments p
       WHERE p.reference=$1 AND p.status IN ('pending','processing')
       FOR UPDATE`,
      [reference],
    );
    const payment = result.rows[0];
    if (!payment) {
      await client.query("COMMIT");
      return;
    }
    await client.query(
      "UPDATE viticket_organizer_fee_payments SET status='failed',failure_reason=$2 WHERE id=$1 AND status IN ('pending','processing')",
      [payment.id, failureReason],
    );
    await client.query(
      `UPDATE viticket_organizer_applications
       SET payment_reference=NULL,payment_transaction_id=NULL,updated_at=NOW()
       WHERE id=$1 AND payment_reference=$2 AND fee_status='pending'`,
      [payment.applicationId, reference],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function recordOrganizerFeePaymentUpdate(update: NylonPaymentUpdate): Promise<boolean> {
  const found = await pool.query<{ id: string; applicationId: string; status: string }>(
    `SELECT id,application_id AS "applicationId",status
     FROM viticket_organizer_fee_payments WHERE reference=$1`,
    [update.reference],
  );
  const payment = found.rows[0];
  if (!payment) return false;
  if (terminalStates.has(payment.status)) return true;
  if (update.type !== "collection" && update.type !== "charge") {
    fail(400, "This Nylon Pay event is not a collection.");
  }
  if (update.mode === "test" && process.env.NODE_ENV === "production") {
    fail(400, "Sandbox transactions cannot verify a production organizer fee.");
  }

  const isSuccess = update.event === "transaction.successful" && update.status === "successful";
  const isFailure = update.event === "transaction.failed" && update.status === "failed";
  const isCancelled = update.event === "transaction.cancelled" && update.status === "cancelled";
  const isProcessing = update.event === "transaction.processing" &&
    ["pending", "processing", "on_hold"].includes(update.status);
  if (!isSuccess && !isFailure && !isCancelled && !isProcessing) {
    fail(400, "Nylon Pay event and transaction status did not match.");
  }
  if (update.amount !== null && (!Number.isSafeInteger(update.amount) || update.amount < 0)) {
    fail(400, "Nylon Pay returned an invalid organizer fee amount.");
  }
  if (update.currency !== null && update.currency !== "UGX") {
    fail(400, "Organizer activation fees must be paid in UGX.");
  }
  if ((isSuccess || isFailure || isCancelled) && (!update.transactionId || !update.amount || update.currency !== "UGX")) {
    fail(400, "Nylon Pay returned incomplete organizer payment details.");
  }
  if (isSuccess && update.mode !== "live" && update.mode !== "test") {
    fail(400, "Nylon Pay did not identify whether this organizer payment was live or test.");
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const locked = await client.query<{
      status: string; amount: number; feeStatus: string; feeAmount: number; paymentReference: string | null;
    }>(
      `SELECT p.status,p.amount,a.fee_status AS "feeStatus",a.fee_amount AS "feeAmount",
              a.payment_reference AS "paymentReference"
       FROM viticket_organizer_fee_payments p
       JOIN viticket_organizer_applications a ON a.id=p.application_id
       WHERE p.id=$1 FOR UPDATE OF p,a`,
      [payment.id],
    );
    const current = locked.rows[0];
    if (!current) {
      await client.query("ROLLBACK");
      return true;
    }
    if (terminalStates.has(current.status)) {
      await client.query("COMMIT");
      return true;
    }
    if ((isSuccess && (update.amount !== Number(current.amount) || update.amount !== Number(current.feeAmount) ||
        current.feeStatus !== "pending" || current.paymentReference !== update.reference)) ||
      ((isFailure || isCancelled) && update.amount !== null && update.amount !== Number(current.amount))) {
      fail(409, "Nylon Pay payment no longer matches this organizer application.");
    }

    if (isProcessing) {
      await client.query(
        `UPDATE viticket_organizer_fee_payments
         SET status='processing',provider_transaction_id=$1
         WHERE id=$2 AND status IN ('pending','processing')`,
        [update.transactionId || null, payment.id],
      );
    } else {
      const paymentStatus = isSuccess ? "paid" : isCancelled ? "cancelled" : "failed";
      await client.query(
        `UPDATE viticket_organizer_fee_payments
         SET status=$1,provider_transaction_id=$2,failure_reason=$3
         WHERE id=$4 AND status IN ('pending','processing')`,
        [paymentStatus, update.transactionId, isSuccess ? null : update.failureReason || (isCancelled ? "The mobile-money payment was cancelled." : "The mobile-money payment failed."), payment.id],
      );
      if (isSuccess) {
        await client.query(
          `UPDATE viticket_organizer_applications
           SET fee_status='paid',status='pending_review',payment_reference=NULL,
               payment_transaction_id=$1,updated_at=NOW()
           WHERE id=$2 AND payment_reference=$3 AND fee_status='pending' AND fee_amount=$4`,
          [update.transactionId, payment.applicationId, update.reference, update.amount],
        );
      } else {
        await client.query(
          `UPDATE viticket_organizer_applications
           SET payment_reference=NULL,payment_transaction_id=NULL,updated_at=NOW()
           WHERE id=$1 AND payment_reference=$2 AND fee_status='pending'`,
          [payment.applicationId, update.reference],
        );
      }
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  return true;
}
