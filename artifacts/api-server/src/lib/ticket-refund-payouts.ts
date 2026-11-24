import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { fail } from "./errors";
import { decryptSecureData } from "./secure-data";
import { logger } from "./logger";
import {
  getNylonTransaction,
  nylonPayClient,
  paymentConfig,
  updateFromNylonTransaction,
  type NylonPaymentUpdate,
} from "./nylonpay";

const terminalStates = new Set(["paid", "failed"]);

function normalizeUgPhone(value: string) {
  const digits = value.replace(/\D/g, "");
  const local = digits.startsWith("256") ? digits.slice(3) : digits.startsWith("0") ? digits.slice(1) : digits;
  if (!/^[37]\d{8}$/.test(local)) throw new Error("Stored refund number is invalid.");
  return `+256${local}`;
}

async function markRefundRetryable(reference: string) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const payout = await client.query(
      `SELECT id,settlement_id,status FROM viticket_ticket_refund_payouts
       WHERE reference=$1 FOR UPDATE`,
      [reference],
    );
    const row = payout.rows[0] as { id: string; settlement_id: string; status: string } | undefined;
    if (!row || terminalStates.has(row.status)) {
      await client.query("COMMIT");
      return;
    }
    await client.query(
      `UPDATE viticket_ticket_refund_payouts SET status='failed',updated_at=NOW()
       WHERE id=$1 AND status='processing'`,
      [row.id],
    );
    await client.query(
      `UPDATE viticket_ticket_settlements
       SET status='refund_due',refund_retry_at=NOW()+INTERVAL '6 hours',updated_at=NOW()
       WHERE id=$1 AND status='refund_processing'`,
      [row.settlement_id],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function markRefundNumberRequired(reference: string) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const payout = await client.query(
      `SELECT id,settlement_id,status FROM viticket_ticket_refund_payouts
       WHERE reference=$1 FOR UPDATE`,
      [reference],
    );
    const row = payout.rows[0] as { id: string; settlement_id: string; status: string } | undefined;
    if (!row || terminalStates.has(row.status)) {
      await client.query("COMMIT");
      return;
    }
    await client.query(
      `UPDATE viticket_ticket_refund_payouts SET status='failed',updated_at=NOW()
       WHERE id=$1 AND status='processing'`,
      [row.id],
    );
    await client.query(
      `UPDATE viticket_ticket_settlements
       SET status='refund_number_required',refund_retry_at=NULL,updated_at=NOW()
       WHERE id=$1 AND status='refund_processing'`,
      [row.settlement_id],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function recordTicketRefundPayoutUpdate(update: NylonPaymentUpdate): Promise<boolean> {
  const found = await pool.query(
    `SELECT id,settlement_id,amount,status
     FROM viticket_ticket_refund_payouts WHERE reference=$1`,
    [update.reference],
  );
  const row = found.rows[0] as {
    id: string; settlement_id: string; amount: number; status: string;
  } | undefined;
  if (!row) return false;
  if (terminalStates.has(row.status)) return true;
  if (update.type !== "payout") fail(400, "This payment event is not a ticket return.");
  if (update.mode === "test" && process.env.NODE_ENV === "production") {
    fail(400, "Sandbox transactions cannot confirm a production ticket return.");
  }

  const successful = update.event === "transaction.successful" && update.status === "successful";
  const failed = update.event === "transaction.failed" && update.status === "failed";
  const cancelled = update.event === "transaction.cancelled" && update.status === "cancelled";
  const processing = update.event === "transaction.processing" &&
    ["pending", "processing", "on_hold"].includes(update.status);
  if (!successful && !failed && !cancelled && !processing) {
    fail(400, "Ticket return event and transfer status did not match.");
  }
  if (update.amount !== null && update.amount !== Number(row.amount)) {
    fail(400, "Ticket return amount did not match the held balance.");
  }
  if (update.currency !== null && update.currency !== "UGX") {
    fail(400, "Ticket returns must be made in UGX.");
  }
  if (successful && (!update.transactionId || update.amount !== Number(row.amount) ||
      update.currency !== "UGX" || (update.mode !== "live" && update.mode !== "test"))) {
    fail(400, "The full UGX ticket return was not verified.");
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const current = await client.query(
      `SELECT p.id,p.status,p.settlement_id
       FROM viticket_ticket_refund_payouts p
       WHERE p.id=$1 FOR UPDATE`,
      [row.id],
    );
    const payout = current.rows[0] as { id: string; status: string; settlement_id: string } | undefined;
    if (!payout || terminalStates.has(payout.status)) {
      await client.query("COMMIT");
      return true;
    }
    const status = processing ? "processing" : successful ? "paid" : "failed";
    await client.query(
      `UPDATE viticket_ticket_refund_payouts
       SET status=$1,provider_transaction_id=COALESCE($2,provider_transaction_id),updated_at=NOW()
       WHERE id=$3 AND status='processing'`,
      [status, update.transactionId || null, payout.id],
    );
    if (successful) {
      await client.query(
        `UPDATE viticket_ticket_settlements
         SET status='refunded',payout_request_id=NULL,refund_retry_at=NULL,updated_at=NOW()
         WHERE id=$1 AND status='refund_processing'`,
        [payout.settlement_id],
      );
    } else if (failed || cancelled) {
      await client.query(
        `UPDATE viticket_ticket_settlements
         SET status='refund_due',refund_retry_at=NOW()+INTERVAL '6 hours',updated_at=NOW()
         WHERE id=$1 AND status='refund_processing'`,
        [payout.settlement_id],
      );
    }
    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function startTicketRefund(settlementId: string) {
  const client = await pool.connect();
  let payout: { id: string; reference: string; amount: number; encryptedPhone: string } | null = null;
  try {
    await client.query("BEGIN");
    const found = await client.query(
      `SELECT s.id,s.amount,s.order_id,p.refund_phone_ciphertext
       FROM viticket_ticket_settlements s
       LEFT JOIN LATERAL (
         SELECT refund_phone_ciphertext FROM viticket_ticket_payments
         WHERE order_id=s.order_id AND status='paid'
         ORDER BY created_at DESC LIMIT 1
       ) p ON true
       WHERE s.id=$1 AND s.status='refund_due'
         AND (s.refund_retry_at IS NULL OR s.refund_retry_at<=NOW())
       FOR UPDATE OF s`,
      [settlementId],
    );
    const row = found.rows[0] as {
      id: string; amount: number; order_id: string; refund_phone_ciphertext: string | null;
    } | undefined;
    if (!row) {
      await client.query("COMMIT");
      return false;
    }
    if (!row.refund_phone_ciphertext) {
      await client.query(
        `UPDATE viticket_ticket_settlements SET status='refund_number_required',refund_retry_at=NULL,updated_at=NOW()
         WHERE id=$1`,
        [row.id],
      );
      await client.query("COMMIT");
      return false;
    }
    const id = randomUUID();
    const reference = randomUUID();
    await client.query(
      `INSERT INTO viticket_ticket_refund_payouts(id,settlement_id,reference,amount,currency,status)
       VALUES($1,$2,$3,$4,'UGX','processing')`,
      [id, row.id, reference, Number(row.amount)],
    );
    await client.query(
      `UPDATE viticket_ticket_settlements SET status='refund_processing',refund_retry_at=NULL,updated_at=NOW()
       WHERE id=$1`,
      [row.id],
    );
    payout = {
      id,
      reference,
      amount: Number(row.amount),
      encryptedPhone: row.refund_phone_ciphertext,
    };
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  if (!payout) return false;

  let phone: string;
  try {
    const stored = decryptSecureData<{ phone: string }>(payout.encryptedPhone);
    phone = normalizeUgPhone(stored.phone);
  } catch {
    await markRefundNumberRequired(payout.reference);
    logger.warn({ reference: payout.reference }, "Ticket return needs a valid buyer destination number");
    return false;
  }

  let verification;
  try {
    verification = await nylonPayClient().verifyPhone({ phoneNumber: phone, purpose: "payout" });
  } catch {
    await markRefundRetryable(payout.reference);
    logger.warn({ reference: payout.reference }, "Ticket return recipient could not be verified; retry scheduled");
    return false;
  }
  if (!verification.isOk || !verification.value.verified || !verification.value.customerName.trim()) {
    await markRefundNumberRequired(payout.reference);
    logger.warn({ reference: payout.reference }, "Ticket return needs a verified buyer destination number");
    return false;
  }
  try {
    const customerName = verification.value.customerName.trim();
    const payment = await nylonPayClient().makePayout({
      amount: payout.amount,
      currency: "UGX",
      customer: { name: customerName, phoneNumber: phone },
      destination: {
        accountHolderName: customerName,
        accountNumber: phone.replace(/^\+/, ""),
        phone,
      },
      description: "ViTicket no-show ticket return",
      reference: payout.reference,
      tags: ["viticket", "ticket-return"],
    });
    payment.on("success", ({ transaction }) => {
      if (transaction) {
        void recordTicketRefundPayoutUpdate(updateFromNylonTransaction(transaction, "success"))
          .catch(err => logger.error({ err, reference: payout?.reference }, "Ticket return confirmation needs reconciliation"));
      }
    });
    payment.on("failed", ({ transaction }) => {
      if (transaction) {
        void recordTicketRefundPayoutUpdate(updateFromNylonTransaction(transaction, "failed"))
          .catch(err => logger.error({ err, reference: payout?.reference }, "Ticket return failure needs reconciliation"));
      }
    });
    payment.on("cancelled", ({ transaction }) => {
      if (transaction) {
        void recordTicketRefundPayoutUpdate(updateFromNylonTransaction(transaction, "cancelled"))
          .catch(err => logger.error({ err, reference: payout?.reference }, "Ticket return cancellation needs reconciliation"));
      }
    });
    payment.on("error", ({ reason }) => {
      if (["AUTH", "VALIDATION", "LIMIT", "ACCOUNT"].includes(reason ?? "")) {
        void markRefundRetryable(payout!.reference)
          .catch(err => logger.error({ err, reference: payout?.reference }, "Ticket return failure needs reconciliation"));
      }
    });
    return true;
  } catch {
    // The provider may have accepted the request before the connection failed.
    // Keep the reservation processing until a signed callback or status lookup resolves it.
    logger.warn({ reference: payout.reference }, "Ticket return needs provider reconciliation");
    return false;
  }
}

export async function attemptDueTicketRefunds(limit = 25) {
  const due = await pool.query<{ id: string }>(
    `SELECT id FROM viticket_ticket_settlements
     WHERE status='refund_due' AND (refund_retry_at IS NULL OR refund_retry_at<=NOW())
     ORDER BY refund_deadline ASC LIMIT $1`,
    [limit],
  );
  if (!due.rows.length) return 0;
  const readiness = await paymentConfig();
  if (!readiness.configured) return 0;
  let started = 0;
  for (const row of due.rows) {
    if (await startTicketRefund(row.id)) started += 1;
  }
  return started;
}

export async function reconcileTicketRefundPayouts(limit = 25) {
  const pending = await pool.query<{ reference: string }>(
    `SELECT reference FROM viticket_ticket_refund_payouts
     WHERE status='processing' AND updated_at<NOW()-INTERVAL '30 seconds'
     ORDER BY created_at ASC LIMIT $1`,
    [limit],
  );
  for (const row of pending.rows) {
    const transaction = await getNylonTransaction(row.reference);
    if (!transaction || transaction.type !== "payout") continue;
    try {
      await recordTicketRefundPayoutUpdate(updateFromNylonTransaction(transaction));
    } catch (error) {
      logger.warn({ err: error, reference: row.reference }, "Ticket return status could not be reconciled");
    }
  }
}
