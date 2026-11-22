import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { decryptKyc } from "./kyc";
import { fail } from "./ticketing";
import {
  nylonPayClient,
  paymentConfig,
  getNylonTransaction,
  updateFromNylonTransaction,
  type NylonPaymentUpdate,
} from "./nylonpay";

const MINIMUM_PAYOUT_UGX = 5_000;
const terminalStates = new Set(["paid", "failed"]);

function normalizeUgPhone(value: string) {
  const digits = value.replace(/\D/g, "");
  const local = digits.startsWith("256") ? digits.slice(3) : digits.startsWith("0") ? digits.slice(1) : digits;
  if (!/^[37]\d{8}$/.test(local)) fail(409, "The organizer's primary mobile-money number is invalid.");
  return `+256${local}`;
}

async function markPayoutFailed(reference: string) {
  await pool.query(
    "UPDATE viticket_payout_requests SET status='failed' WHERE reference=$1 AND status='processing'",
    [reference],
  );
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
        .catch(() => console.error("Nylon Pay payout success needs reconciliation."));
    }
  });
  payment.on("failed", ({ transaction }) => {
    if (transaction) {
      void recordOrganizerPayoutUpdate(updateFromNylonTransaction(transaction, "failed"))
        .catch(() => console.error("Nylon Pay payout failure needs reconciliation."));
    }
  });
  payment.on("cancelled", ({ transaction }) => {
    if (transaction) {
      void recordOrganizerPayoutUpdate(updateFromNylonTransaction(transaction, "cancelled"))
        .catch(() => console.error("Nylon Pay payout cancellation needs reconciliation."));
    }
  });
  payment.on("error", ({ reason }) => {
    if (["AUTH", "VALIDATION", "LIMIT", "ACCOUNT"].includes(reason ?? "")) {
      void markPayoutFailed(reference)
        .catch(() => console.error("Nylon Pay payout failure needs reconciliation."));
    }
  });
}

export async function attemptAutomaticOrganizerPayout(organizerId: string): Promise<boolean> {
  try {
    const readiness = await paymentConfig();
    if (!readiness.configured) return false;
    const applicationResult = await pool.query<{
      status: string; feeStatus: string; encryptedKyc: string | null;
    }>(
      `SELECT status,fee_status AS "feeStatus",data->>'encryptedKyc' AS "encryptedKyc"
       FROM viticket_organizer_applications WHERE owner=$1`,
      [organizerId],
    );
    const application = applicationResult.rows[0];
    if (!application || application.status !== "approved" ||
        !["paid", "waived"].includes(application.feeStatus) || !application.encryptedKyc) {
      return false;
    }
    const kyc = decryptKyc<{ phonePrimary: string }>(application.encryptedKyc);
    const phone = normalizeUgPhone(kyc.phonePrimary);
    const phoneResult = await nylonPayClient().verifyPhone({ phoneNumber: phone, purpose: "payout" });
    if (!phoneResult.isOk || !phoneResult.value.verified || !phoneResult.value.customerName.trim()) {
      return false;
    }
    const customerName = phoneResult.value.customerName.trim();

    const client = await pool.connect();
    let payout: { id: string; reference: string; amount: number; phone: string } | null = null;
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`viticket-organizer-payout:${organizerId}`]);
      const sales = await client.query<{ gross: string; fees: string }>(
        `SELECT
           COALESCE(SUM(GREATEST((o.data->>'subtotal')::integer-COALESCE((o.data->>'discount')::integer,0),0)),0)::text AS gross,
           COALESCE(SUM(COALESCE((o.data->>'fee')::integer,0)),0)::text AS fees
         FROM viticket_orders o
         JOIN viticket_events e ON e.id=o.event_id
         WHERE e.owner=$1 AND o.status='confirmed'
           AND COALESCE(NULLIF(o.data->'nylonpay'->>'transactionId',''),NULLIF(o.data->'marzpay'->>'transactionId','')) IS NOT NULL
           AND COALESCE(o.data->'nylonpay'->>'state',o.data->'marzpay'->>'state')='paid'`,
        [organizerId],
      );
      const reserved = await client.query<{ amount: string }>(
        `SELECT COALESCE(SUM(amount),0)::text AS amount
         FROM viticket_payout_requests WHERE organizer_id=$1 AND status IN ('processing','paid')`,
        [organizerId],
      );
      const gross = Number(sales.rows[0]?.gross ?? 0);
      const fees = Number(sales.rows[0]?.fees ?? 0);
      const alreadyReserved = Number(reserved.rows[0]?.amount ?? 0);
      const available = Math.max(0, gross - fees - alreadyReserved);
      const amount = Math.min(available, 2_147_483_647);
      if (!Number.isSafeInteger(amount) || amount < MINIMUM_PAYOUT_UGX) {
        await client.query("COMMIT");
        return false;
      }
      const id = randomUUID();
      const reference = randomUUID();
      await client.query(
        `INSERT INTO viticket_payout_requests
         (id,organizer_id,amount,currency,phone,reference,status)
         VALUES($1,$2,$3,'UGX',$4,$5,'processing')`,
        [id, organizerId, amount, phone, reference],
      );
      payout = { id, reference, amount, phone };
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }

    if (!payout) return false;
    try {
      await startProviderPayout({ ...payout, customerName });
      return true;
    } catch {
      // Preserve the processing reservation after an ambiguous provider error.
      // A signed callback or status reconciliation must resolve it before retrying.
      console.error("Nylon Pay organizer payout needs status reconciliation.");
      return false;
    }
  } catch {
    // Keep the organizer's share available in the ledger; never report a transfer
    // as paid when the recipient check or provider request could not be confirmed.
    console.error("Automatic organizer payout was not started.");
    return false;
  }
}

export async function recordOrganizerPayoutUpdate(update: NylonPaymentUpdate): Promise<boolean> {
  const found = await pool.query<{ id: string; amount: number; status: string }>(
    `SELECT id,amount,status FROM viticket_payout_requests WHERE reference=$1`,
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
  const result = await pool.query(
    `UPDATE viticket_payout_requests
     SET status=$1,provider_id=COALESCE($2,provider_id)
     WHERE id=$3 AND status='processing'`,
    [status, update.transactionId || null, request.id],
  );
  return Boolean(result.rowCount);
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
      console.error("Nylon Pay payout status could not be reconciled.");
    }
  }
}
