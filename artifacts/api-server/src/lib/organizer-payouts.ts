import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { decryptKyc } from "./kyc";
import { fail } from "./ticketing";
import { logger } from "./logger";
import {
  nylonPayClient,
  paymentConfig,
  getNylonTransaction,
  updateFromNylonTransaction,
  type NylonPaymentUpdate,
} from "./nylonpay";

const MINIMUM_PAYOUT_UGX = 5_000;
const terminalStates = new Set(["paid", "failed"]);
export type OrganizerPayoutMode = "manual" | "automatic";

type VerifiedPayoutRecipient = { phone: string; customerName: string };

async function organizerPayoutApplication(organizerId: string) {
  const result = await pool.query<{
    status: string; feeStatus: string; encryptedKyc: string | null;
  }>(
    `SELECT status,fee_status AS "feeStatus",data->>'encryptedKyc' AS "encryptedKyc"
     FROM viticket_organizer_applications WHERE owner=$1`,
    [organizerId],
  );
  return result.rows[0];
}

export async function getOrganizerPayoutDestination(organizerId: string): Promise<string | null> {
  const application = await organizerPayoutApplication(organizerId);
  if (!application || application.status !== "approved" ||
      !["paid", "waived"].includes(application.feeStatus) || !application.encryptedKyc) {
    return null;
  }
  try {
    const kyc = decryptKyc<{ phonePrimary: string }>(application.encryptedKyc);
    return normalizeUgPhone(kyc.phonePrimary);
  } catch {
    return null;
  }
}

function normalizeUgPhone(value: string) {
  const digits = value.replace(/\D/g, "");
  const local = digits.startsWith("256") ? digits.slice(3) : digits.startsWith("0") ? digits.slice(1) : digits;
  if (!/^[37]\d{8}$/.test(local)) fail(409, "The organizer's primary mobile-money number is invalid.");
  return `+256${local}`;
}

async function markPayoutFailed(reference: string) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const found = await client.query(
      "UPDATE viticket_payout_requests SET status='failed' WHERE reference=$1 AND status='processing' RETURNING id",
      [reference],
    );
    if (found.rows[0]) {
      await client.query(
        `UPDATE viticket_ticket_settlements
         SET status='organizer_eligible',payout_request_id=NULL,payout_retry_at=NOW()+INTERVAL '6 hours',updated_at=NOW()
         WHERE payout_request_id=$1 AND status='organizer_processing'`,
        [(found.rows[0] as { id: string }).id],
      );
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function startProviderPayout({
  reference,
  amount,
  phone,
  customerName,
}: {
  reference: string;
  amount: number;
  phone: string;
  customerName: string;
}) {
  const payment = await nylonPayClient().makePayout({
    amount,
    currency: "UGX",
    customer: { name: customerName, phoneNumber: phone },
    destination: {
      accountHolderName: customerName,
      accountNumber: phone.replace(/^\+/, ""),
      phone,
    },
    description: "ViTicket organizer share settlement",
    reference,
    tags: ["viticket", "organizer-settlement"],
  });
  payment.on("success", ({ transaction }) => {
    if (transaction) {
      void recordOrganizerPayoutUpdate(updateFromNylonTransaction(transaction, "success"))
        .catch(err => logger.error({ err, reference }, "Organizer payout success needs reconciliation"));
    }
  });
  payment.on("failed", ({ transaction }) => {
    if (transaction) {
      void recordOrganizerPayoutUpdate(updateFromNylonTransaction(transaction, "failed"))
        .catch(err => logger.error({ err, reference }, "Organizer payout failure needs reconciliation"));
    }
  });
  payment.on("cancelled", ({ transaction }) => {
    if (transaction) {
      void recordOrganizerPayoutUpdate(updateFromNylonTransaction(transaction, "cancelled"))
        .catch(err => logger.error({ err, reference }, "Organizer payout cancellation needs reconciliation"));
    }
  });
  payment.on("error", ({ reason }) => {
    if (["AUTH", "VALIDATION", "LIMIT", "ACCOUNT"].includes(reason ?? "")) {
      void markPayoutFailed(reference)
        .catch(err => logger.error({ err, reference }, "Organizer payout failure needs reconciliation"));
    }
  });
}

export async function reserveEligibleOrganizerPayout(
  organizerId: string,
  mode: OrganizerPayoutMode,
  phone: string,
) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`viticket-organizer-payout:${organizerId}`]);
    const eligible = await client.query<{ id: string; organizer_amount: number }>(
      `SELECT id,organizer_amount
       FROM viticket_ticket_settlements
       WHERE organizer_id=$1 AND status='organizer_eligible'
         AND (payout_retry_at IS NULL OR payout_retry_at<=NOW())
       ORDER BY created_at ASC,ticket_id ASC
       LIMIT 10000
       FOR UPDATE SKIP LOCKED`,
      [organizerId],
    );
    const selected: string[] = [];
    let amount = 0;
    for (const share of eligible.rows) {
      const value = Number(share.organizer_amount);
      if (!Number.isSafeInteger(value) || value < 0 || amount + value > 2_147_483_647) continue;
      amount += value;
      selected.push(share.id);
    }
    if (amount < MINIMUM_PAYOUT_UGX || !selected.length) {
      await client.query("COMMIT");
      return null;
    }

    const id = randomUUID();
    const reference = randomUUID();
    const inserted = await client.query<{
      id: string; amount: number; currency: string; status: string; reference: string; createdAt: Date; mode: string;
    }>(
      `INSERT INTO viticket_payout_requests
       (id,organizer_id,amount,currency,phone,reference,payout_mode,status)
       VALUES($1,$2,$3,'UGX',$4,$5,$6,'processing')
       RETURNING id,amount,currency,status,reference,created_at AS "createdAt",payout_mode AS mode`,
      [id, organizerId, amount, phone, reference, mode],
    );
    const reserved = await client.query(
      `UPDATE viticket_ticket_settlements
       SET status='organizer_processing',payout_request_id=$1,payout_retry_at=NULL,updated_at=NOW()
       WHERE id=ANY($2::text[]) AND status='organizer_eligible'`,
      [id, selected],
    );
    if (reserved.rowCount !== selected.length) {
      fail(409, "The eligible organizer balance changed before it could be reserved.");
    }
    await client.query("COMMIT");
    const request = inserted.rows[0];
    return { ...request, createdAt: new Date(request.createdAt).toISOString() };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function getVerifiedPayoutRecipient(
  organizerId: string,
  mode: OrganizerPayoutMode,
): Promise<VerifiedPayoutRecipient | null> {
  const manual = mode === "manual";
  const readiness = await paymentConfig();
  if (!readiness.configured) {
    if (manual) fail(503, "Mobile-money payouts are temporarily unavailable. Try again later.");
    return null;
  }
  const application = await organizerPayoutApplication(organizerId);
  if (!application || application.status !== "approved" ||
      !["paid", "waived"].includes(application.feeStatus) || !application.encryptedKyc) {
    if (manual) fail(409, "Complete organizer verification before requesting a withdrawal.");
    return null;
  }
  const kyc = decryptKyc<{ phonePrimary: string }>(application.encryptedKyc);
  const phone = normalizeUgPhone(kyc.phonePrimary);
  let phoneResult;
  try {
    phoneResult = await nylonPayClient().verifyPhone({ phoneNumber: phone, purpose: "payout" });
  } catch {
    if (manual) fail(503, "We could not verify the mobile-money destination. Try again later.");
    return null;
  }
  if (!phoneResult.isOk || !phoneResult.value.verified || !phoneResult.value.customerName.trim()) {
    if (manual) fail(409, "The activation-fee phone is not currently verified for withdrawals.");
    await pool.query(
      `UPDATE viticket_ticket_settlements
       SET payout_retry_at=NOW()+INTERVAL '6 hours',updated_at=NOW()
       WHERE organizer_id=$1 AND status='organizer_eligible'`,
      [organizerId],
    );
    return null;
  }
  return { phone, customerName: phoneResult.value.customerName.trim() };
}

async function runOrganizerPayout(organizerId: string, mode: OrganizerPayoutMode) {
  const balance = await pool.query<{ amount: string }>(
    `SELECT COALESCE(SUM(organizer_amount),0)::text AS amount
     FROM viticket_ticket_settlements
     WHERE organizer_id=$1 AND status='organizer_eligible'
       AND (payout_retry_at IS NULL OR payout_retry_at<=NOW())`,
    [organizerId],
  );
  if (Number(balance.rows[0]?.amount ?? 0) < MINIMUM_PAYOUT_UGX) return null;
  const recipient = await getVerifiedPayoutRecipient(organizerId, mode);
  if (!recipient) return null;
  const payout = await reserveEligibleOrganizerPayout(organizerId, mode, recipient.phone);
  if (!payout) return null;
  try {
    await startProviderPayout({ ...payout, phone: recipient.phone, customerName: recipient.customerName });
  } catch {
    // Keep proceeds reserved after an ambiguous provider response. Reconciliation
    // or a signed callback must resolve it before either payout path can reuse them.
    logger.warn({ reference: payout.reference }, "Organizer payout needs status reconciliation");
  }
  return payout;
}

export async function attemptAutomaticOrganizerPayout(organizerId: string): Promise<boolean> {
  try {
    return Boolean(await runOrganizerPayout(organizerId, "automatic"));
  } catch (error) {
    logger.warn({ organizerId }, "Automatic organizer payout was not started");
    return false;
  }
}

export async function requestManualOrganizerPayout(organizerId: string) {
  const payout = await runOrganizerPayout(organizerId, "manual");
  if (!payout) fail(409, "There is no available balance of at least UGX 5,000 to withdraw.");
  return payout;
}

export async function recordOrganizerPayoutUpdate(update: NylonPaymentUpdate): Promise<boolean> {
  const found = await pool.query<{ id: string; amount: number; status: string; organizer_id: string }>(
    `SELECT id,amount,status,organizer_id FROM viticket_payout_requests WHERE reference=$1`,
    [update.reference],
  );
  const request = found.rows[0];
  if (!request) return false;
  if (terminalStates.has(request.status)) return true;
  if (update.type !== "payout") fail(400, "This Nylon Pay event is not an organizer payout.");
  if (update.mode === "test" && process.env.NODE_ENV === "production") {
    fail(400, "Sandbox transactions cannot confirm a production organizer payout.");
  }

  const isSuccess = update.event === "transaction.successful" && update.status === "successful";
  const isFailure = update.event === "transaction.failed" && update.status === "failed";
  const isCancelled = update.event === "transaction.cancelled" && update.status === "cancelled";
  const isProcessing = update.event === "transaction.processing" &&
    ["pending", "processing", "on_hold"].includes(update.status);
  if (!isSuccess && !isFailure && !isCancelled && !isProcessing) {
    fail(400, "Nylon Pay payout event and transaction status did not match.");
  }
  if (update.amount !== null && update.amount !== Number(request.amount)) {
    fail(400, "Nylon Pay payout amount did not match the organizer balance.");
  }
  if (update.currency !== null && update.currency !== "UGX") {
    fail(400, "Organizer payouts must be made in UGX.");
  }
  if (isSuccess && (!update.transactionId || update.amount !== Number(request.amount) ||
      update.currency !== "UGX" || (update.mode !== "live" && update.mode !== "test"))) {
    fail(400, "Nylon Pay did not verify the full UGX organizer payout.");
  }

  const status = isProcessing ? "processing" : isSuccess ? "paid" : "failed";
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const locked = await client.query(
      "SELECT id,status FROM viticket_payout_requests WHERE id=$1 FOR UPDATE",
      [request.id],
    );
    if (!locked.rows[0] || terminalStates.has(String((locked.rows[0] as { status: string }).status))) {
      await client.query("COMMIT");
      return true;
    }
    const result = await client.query(
      `UPDATE viticket_payout_requests
       SET status=$1,provider_id=COALESCE($2,provider_id)
       WHERE id=$3 AND status='processing'`,
      [status, update.transactionId || null, request.id],
    );
    if (isSuccess) {
      await client.query(
        `UPDATE viticket_ticket_settlements
         SET status='organizer_paid',payout_request_id=NULL,payout_retry_at=NULL,updated_at=NOW()
         WHERE payout_request_id=$1 AND status='organizer_processing'`,
        [request.id],
      );
    } else if (isFailure || isCancelled) {
      await client.query(
        `UPDATE viticket_ticket_settlements
         SET status='organizer_eligible',payout_request_id=NULL,payout_retry_at=NOW()+INTERVAL '6 hours',updated_at=NOW()
         WHERE payout_request_id=$1 AND status='organizer_processing'`,
        [request.id],
      );
    }
    await client.query("COMMIT");
    return Boolean(result.rowCount);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function reconcileOrganizerPayouts(organizerId: string): Promise<void> {
  const pending = await pool.query<{ reference: string }>(
    `SELECT reference FROM viticket_payout_requests
     WHERE organizer_id=$1 AND status='processing'
     ORDER BY created_at ASC LIMIT 10`,
    [organizerId],
  );
  for (const request of pending.rows) {
    const transaction = await getNylonTransaction(request.reference);
    if (!transaction || transaction.type !== "payout") continue;
    try {
      await recordOrganizerPayoutUpdate(updateFromNylonTransaction(transaction));
    } catch {
      logger.warn({ reference: request.reference }, "Nylon Pay payout status could not be reconciled");
    }
  }
}
