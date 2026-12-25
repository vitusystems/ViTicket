import { randomUUID } from "node:crypto";
import type { TicketPaymentStatus } from "@workspace/api-zod";
import { pool } from "@workspace/db";
import { calculateServiceFee, complete, fail, mutateOrder, verifiedClerkIdentity, type TicketPaymentSettlement, type VerifiedIdentity } from "./ticketing";
import {
  assertTicketCollectionReady,
  createTicketCollection,
  getNylonTransaction,
  updateFromNylonTransaction,
  type NylonPaymentUpdate,
} from "./nylonpay";
import {
  getTicketCollectionStatus,
  type MarzPayCollectionResult,
} from "./marzpay";
import { attemptAutomaticOrganizerPayout } from "./organizer-payouts";
import { encryptSecureData } from "./secure-data";

type OrderPaymentRow = {
  id: string;
  event_id: string;
  owner: string;
  data: {
    subtotal: number;
    discount: number;
    fee: number;
    serviceFeePercent?: number;
    total: number;
    travel?: unknown;
    currency: string;
    expiresAt: string;
    eventDate: string;
    nylonpay?: { state?: string; reference?: string; transactionId?: string; paymentId?: string; method?: string };
    marzpay?: { state?: string; reference?: string; transactionId?: string; paymentId?: string; method?: string };
  };
  event_archived?: string;
  status: string;
  expires_at: Date;
};

type PaymentRow = {
  id: string;
  order_id: string;
  reference: string;
  provider_transaction_id: string | null;
  status: string;
  amount: number;
  currency: string;
  message: string | null;
  created_at: Date;
  updated_at: Date;
  owner: string;
};

function normalizeUgPhone(value: string) {
  const digits = value.replace(/\D/g, "");
  const local = digits.startsWith("256") ? digits.slice(3) : digits.startsWith("0") ? digits.slice(1) : digits;
  if (!/^[37]\d{8}$/.test(local)) fail(400, "Enter a valid Ugandan mobile money number.");
  return `+256${local}`;
}

function toStatus(row: PaymentRow | undefined, amount: number): TicketPaymentStatus {
  const status = row?.status ?? "not_started";
  const messages: Record<string, string> = {
    not_started: "Enter your MTN Mobile Money or Airtel Money number to receive a payment approval prompt.",
    initiating: "Starting your mobile-money payment. Keep this page open; do not start another payment.",
    processing: "Approve the payment prompt on your phone. Tickets issue only after payment is confirmed.",
    paid: "Payment verified. Your tickets are ready.",
    failed: "The payment did not complete. You can try again while your hold is active.",
    cancelled: "The payment was cancelled. You can try again while your hold is active.",
  };
  return {
    status: status as TicketPaymentStatus["status"],
    amount: Number(row?.amount ?? amount),
    currency: "UGX",
    reference: row?.reference ?? null,
    message: messages[status] ?? "Payment status is being checked.",
  };
}

async function ownedOrder(owner: string, id: string) {
  const result = await pool.query<OrderPaymentRow>(
    `SELECT o.id,o.event_id,o.owner,o.data,o.status,o.expires_at,e.data->>'archived' AS event_archived
     FROM viticket_orders o JOIN viticket_events e ON e.id=o.event_id WHERE o.id=$1 AND o.owner=$2`,
    [id, owner],
  );
  if (!result.rows[0]) fail(404, "Booking not found in your account.");
  return result.rows[0];
}

async function latestPayment(orderId: string) {
  const result = await pool.query<PaymentRow>(
    `SELECT p.id,p.order_id,p.reference,p.provider_transaction_id,p.status,p.amount,p.currency,p.message,p.created_at,p.updated_at,o.owner
     FROM viticket_ticket_payments p JOIN viticket_orders o ON o.id=p.order_id
     WHERE p.order_id=$1 ORDER BY p.created_at DESC LIMIT 1`,
    [orderId],
  );
  return result.rows[0];
}

async function updateOrderPaymentMeta(owner: string, orderId: string, payment: PaymentRow, provider: "nylonpay" | "marzpay" = "nylonpay") {
  await mutateOrder(owner, orderId, order => {
    const current = (order as unknown as Record<string, { state?: string } | undefined>)[provider];
    if (order.status === "confirmed" || current?.state === "paid") return;
    Object.assign(order, {
      [provider]: {
        state: payment.status,
        reference: payment.reference,
        transactionId: payment.provider_transaction_id ?? "",
        paymentId: payment.id,
      },
    });
  });
}

async function markFailed(
  payment: PaymentRow,
  status: "failed" | "cancelled",
  message: string,
  provider: "nylonpay" | "marzpay" = "nylonpay",
  failureReason: string | null = message,
) {
  await mutateOrder(payment.owner, payment.order_id, order => {
    const current = (order as unknown as Record<string, { state?: string } | undefined>)[provider];
    if (order.status === "confirmed" || current?.state === "paid") return;
    order.expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();
    Object.assign(order, {
      [provider]: {
        state: status,
        reference: payment.reference,
        transactionId: payment.provider_transaction_id ?? "",
        paymentId: payment.id,
      },
    });
  }, async client => {
    await client.query(
      "UPDATE viticket_ticket_payments SET status=$1,message=$2,failure_reason=$3,updated_at=NOW() WHERE id=$4 AND status IN ('initiating','processing')",
      [status, message, failureReason, payment.id],
    );
  });
}

async function updatePendingPayment(payment: PaymentRow, message: string) {
  const changed = await pool.query<PaymentRow>(
    `UPDATE viticket_ticket_payments p
     SET status=CASE WHEN status='initiating' THEN 'processing' ELSE status END,
         message=CASE WHEN status IN ('initiating','processing') THEN $1 ELSE message END,
         updated_at=NOW()
     FROM viticket_orders o WHERE p.id=$2 AND p.order_id=o.id
     RETURNING p.id,p.order_id,p.reference,p.provider_transaction_id,p.status,p.amount,p.currency,p.message,p.created_at,p.updated_at,o.owner`,
    [message, payment.id],
  );
  if (changed.rows[0]) {
    await updateOrderPaymentMeta(payment.owner, payment.order_id, changed.rows[0]);
  }
}

async function tryAutomaticPayoutForOrder(orderId: string) {
  try {
    const event = await pool.query<{ owner: string | null }>(
      `SELECT e.owner FROM viticket_orders o
       JOIN viticket_events e ON e.id=o.event_id WHERE o.id=$1`,
      [orderId],
    );
    const organizerId = event.rows[0]?.owner;
    if (organizerId) await attemptAutomaticOrganizerPayout(organizerId);
  } catch {
    console.error("Automatic organizer payout could not be reconciled.");
  }
}

export async function startTicketPayment(owner: string, orderId: string, rawPhone: string): Promise<TicketPaymentStatus> {
  const initialOrder = await ownedOrder(owner, orderId);
  if (initialOrder.event_archived === "true") fail(409, "This event has been removed from public listings, so checkout is no longer available.");
  if (initialOrder.data.travel) fail(503, "Travel bookings are coming soon.");
  const initialSubtotal = Math.max(0, Number(initialOrder.data.subtotal) || 0);
  const initialDiscount = Math.min(initialSubtotal, Math.max(0, Number(initialOrder.data.discount) || 0));
  if (initialSubtotal - initialDiscount === 0) {
    if (initialOrder.status !== "held" || new Date(initialOrder.expires_at).getTime() <= Date.now()) {
      fail(409, "This ticket hold has expired. Reserve the tickets again.");
    }
    if (Date.parse(initialOrder.data.eventDate) <= Date.now()) fail(409, "This event has already started.");
    const identity = await verifiedClerkIdentity(owner);
    await complete(owner, orderId, {
      name: identity.name, email: identity.email, phone: "",
    }, async () => identity, {
      reference: `free-${orderId}`,
      transactionId: `FREE:${orderId}`,
      method: "free",
    });
    return {
      status: "paid",
      amount: 0,
      currency: "UGX",
      reference: null,
      message: "Free tickets are confirmed and ready in My tickets.",
    };
  }
  const phone = normalizeUgPhone(rawPhone);
  const identity = await verifiedClerkIdentity(owner);
  await assertTicketCollectionReady(phone);
  const client = await pool.connect();
  let payment: PaymentRow;
  try {
    await client.query("BEGIN");
    const found = await client.query<{ event_id: string }>(
      "SELECT event_id FROM viticket_orders WHERE id=$1 AND owner=$2",
      [orderId, owner],
    );
    if (!found.rows[0]) fail(404, "Booking not found in your account.");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [found.rows[0].event_id]);
    const orderResult = await client.query<OrderPaymentRow>(
      `SELECT o.id,o.event_id,o.owner,o.data,o.status,o.expires_at,e.data->>'archived' AS event_archived
       FROM viticket_orders o JOIN viticket_events e ON e.id=o.event_id
       WHERE o.id=$1 AND o.owner=$2 FOR UPDATE OF o`,
      [orderId, owner],
    );
    const order = orderResult.rows[0];
    if (!order) fail(404, "Booking not found in your account.");
    if (order.event_archived === "true") fail(409, "This event has been removed from public listings, so checkout is no longer available.");
    if (order.data.travel) fail(503, "Travel bookings are coming soon.");
    const current = await client.query<PaymentRow>(
      `SELECT p.id,p.order_id,p.reference,p.provider_transaction_id,p.status,p.amount,p.currency,p.message,p.created_at,p.updated_at,o.owner
       FROM viticket_ticket_payments p JOIN viticket_orders o ON o.id=p.order_id
       WHERE p.order_id=$1 ORDER BY p.created_at DESC LIMIT 1 FOR UPDATE OF p`,
      [orderId],
    );
    if (current.rows[0]?.status === "paid") {
      await client.query("COMMIT");
      return toStatus(current.rows[0], Number(order.data.total));
    }
    if (["initiating", "processing"].includes(current.rows[0]?.status ?? "")) {
      await client.query("COMMIT");
      return toStatus(current.rows[0], Number(order.data.total));
    }
    if (order.status !== "held" || new Date(order.expires_at).getTime() <= Date.now()) {
      fail(409, "This ticket hold has expired. Reserve the tickets again before paying.");
    }
    if (order.data.currency !== "UGX") fail(400, "Mobile-money ticket payments are available in UGX only.");
    const subtotal = Math.max(0, Number(order.data.subtotal) || 0);
    const discount = Math.min(subtotal, Math.max(0, Number(order.data.discount) || 0));
    const buyerTotal = subtotal - discount;
    const serviceFeePercent = Number(order.data.serviceFeePercent ?? 6);
    const fee = calculateServiceFee(subtotal, discount, serviceFeePercent);
    if (!Number.isSafeInteger(buyerTotal) || buyerTotal < 500 || buyerTotal > 10_000_000) {
      fail(400, "Mobile-money ticket payments must be between UGX 500 and UGX 10,000,000.");
    }
    if (Date.parse(order.data.eventDate) <= Date.now()) fail(409, "This event has already started.");

    const reference = randomUUID();
    const paymentId = randomUUID();
    const extendedExpiry = new Date(Date.now() + 24 * 60 * 60_000).toISOString();
    const refundPhoneCiphertext = encryptSecureData({ phone });
    order.data = { ...order.data, fee, serviceFeePercent, total: buyerTotal };
    const stored = {
      ...order.data,
      expiresAt: extendedExpiry,
      nylonpay: { state: "initiating", reference, transactionId: "", paymentId },
    };
    await client.query(
      "INSERT INTO viticket_ticket_payments(id,order_id,reference,status,amount,currency,refund_phone_ciphertext,message) VALUES($1,$2,$3,'initiating',$4,'UGX',$5,$6)",
      [paymentId, orderId, reference, buyerTotal, refundPhoneCiphertext, "Waiting to start the mobile-money request."],
    );
    await client.query("UPDATE viticket_orders SET data=$1,expires_at=$2 WHERE id=$3 AND owner=$4", [JSON.stringify(stored), extendedExpiry, orderId, owner]);
    await client.query("COMMIT");
    payment = {
      id: paymentId, order_id: orderId, reference, provider_transaction_id: null,
      status: "initiating", amount: buyerTotal, currency: "UGX",
      message: "Starting mobile-money payment.", created_at: new Date(), updated_at: new Date(), owner,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  try {
    const started = await createTicketCollection({
      amount: payment.amount, phone, reference: payment.reference, customerName: identity.name,
    });
    started.on("processing", () => {
      void updatePendingPayment(payment, "Approve the mobile money prompt on your phone.");
    });
    started.on("success", ({ transaction }) => {
      if (transaction) void recordTicketPaymentWebhook(payment.reference, updateFromNylonTransaction(transaction, "success"), async () => identity);
    });
    started.on("failed", ({ transaction }) => {
      if (transaction) void recordTicketPaymentWebhook(payment.reference, updateFromNylonTransaction(transaction, "failed"), async () => identity);
    });
    started.on("cancelled", ({ transaction }) => {
      if (transaction) void recordTicketPaymentWebhook(payment.reference, updateFromNylonTransaction(transaction, "cancelled"), async () => identity);
    });
    started.on("error", ({ reason }) => {
      if (["AUTH", "VALIDATION", "LIMIT", "ACCOUNT"].includes(reason ?? "")) {
        void markFailed(
          payment,
          "failed",
          "The mobile-money request could not start. Check your number and try again.",
          "nylonpay",
          `The payment provider rejected the request (${reason ?? "unknown reason"}).`,
        );
      }
    });
    const changed = await pool.query<PaymentRow>(
      `UPDATE viticket_ticket_payments p SET provider_transaction_id=COALESCE($1,p.provider_transaction_id),
       status=CASE WHEN status='paid' THEN 'paid' ELSE 'processing' END,
       message=CASE WHEN status='paid' THEN message ELSE 'Approve the mobile money prompt on your phone.' END,
       updated_at=NOW()
       FROM viticket_orders o WHERE p.id=$2 AND p.order_id=o.id
       RETURNING p.id,p.order_id,p.reference,p.provider_transaction_id,p.status,p.amount,p.currency,p.message,p.created_at,p.updated_at,o.owner`,
      [null, payment.id],
    );
    if (changed.rows[0]) {
      payment = changed.rows[0];
      await updateOrderPaymentMeta(owner, orderId, payment);
    }
  } catch {
    // A failed request can be ambiguous; keep the same reference active so a
    // status check or signed callback can reconcile it without a second charge.
  }

  const latest = await latestPayment(orderId);
  return toStatus(latest, payment.amount);
}

async function applyPaymentUpdate(
  reference: string,
  update: NylonPaymentUpdate,
  identityResolver: (owner: string) => Promise<VerifiedIdentity> = verifiedClerkIdentity,
) {
  if (update.reference !== reference) fail(400, "The payment reference did not match the callback.");
  const paymentResult = await pool.query<PaymentRow>(
    `SELECT p.id,p.order_id,p.reference,p.provider_transaction_id,p.status,p.amount,p.currency,p.message,p.created_at,p.updated_at,o.owner
     FROM viticket_ticket_payments p JOIN viticket_orders o ON o.id=p.order_id WHERE p.reference=$1`,
    [reference],
  );
  const payment = paymentResult.rows[0];
  if (!payment || ["paid", "failed", "cancelled"].includes(payment.status)) return;
  const provider = update.provider ?? "nylonpay";
  if (update.type !== "collection" && update.type !== "charge") {
    fail(400, "This provider event is not a collection.");
  }
  if (update.mode === "test" && process.env.NODE_ENV === "production") {
    fail(400, "Sandbox payments cannot issue production tickets.");
  }

  const isSuccess = update.event === "transaction.successful" && update.status === "successful";
  const isFailure = update.event === "transaction.failed" && update.status === "failed";
  const isCancelled = update.event === "transaction.cancelled" && update.status === "cancelled";
  const isProcessing = update.event === "transaction.processing" &&
    ["pending", "processing", "on_hold"].includes(update.status);
  if (!isSuccess && !isFailure && !isCancelled && !isProcessing) {
    fail(400, "Payment event and transaction status did not match.");
  }
  if (update.amount !== null && (!Number.isSafeInteger(update.amount) || update.amount < 0)) {
    fail(400, "The payment provider returned an invalid amount.");
  }
  if (update.currency !== null && update.currency !== "UGX") {
    fail(400, "Ticket payments must be made in UGX.");
  }
  if (isProcessing) {
    const changed = await pool.query<PaymentRow>(
      `UPDATE viticket_ticket_payments p
       SET status='processing',provider_transaction_id=COALESCE($1,p.provider_transaction_id),updated_at=NOW()
       FROM viticket_orders o
       WHERE p.reference=$2 AND p.order_id=o.id AND p.status IN ('initiating','processing')
       RETURNING p.id,p.order_id,p.reference,p.provider_transaction_id,p.status,p.amount,p.currency,p.message,p.created_at,p.updated_at,o.owner`,
      [update.transactionId || null, reference],
    );
    if (changed.rows[0]) {
      await updateOrderPaymentMeta(payment.owner, payment.order_id, changed.rows[0], provider);
    }
    return;
  }

  if (isSuccess) {
    if (!update.transactionId || update.amount !== Number(payment.amount) || update.currency !== "UGX" ||
        (update.mode !== "live" && update.mode !== "test")) {
      fail(400, "The provider did not verify the full UGX amount for this ticket booking.");
    }
    const identity = await identityResolver(payment.owner);
    const settlement: TicketPaymentSettlement = {
      paymentId: payment.id,
      reference,
      transactionId: update.transactionId,
      method: provider,
    };
    await complete(payment.owner, payment.order_id, {
      name: identity.name, email: identity.email, phone: "",
    }, async () => identity, settlement);
    void tryAutomaticPayoutForOrder(payment.order_id);
    return;
  }

  if ((isFailure || isCancelled) && update.amount !== null && update.amount !== Number(payment.amount)) {
    fail(400, "The failed payment did not match the booking amount.");
  }
  const status = isCancelled ? "cancelled" : "failed";
  await markFailed(payment, status, status === "cancelled"
    ? "The mobile money request was cancelled. You can retry while the ticket hold is active."
     : "The payment did not complete. You can retry while the ticket hold is active.",
  provider, update.failureReason || undefined);
}

export async function recordTicketPaymentWebhook(
  reference: string,
  update: NylonPaymentUpdate,
  identityResolver?: (owner: string) => Promise<VerifiedIdentity>,
): Promise<boolean> {
  const found = await pool.query("SELECT 1 FROM viticket_ticket_payments WHERE reference=$1", [reference]);
  if (!found.rowCount) return false;
  await applyPaymentUpdate(reference, update, identityResolver);
  return true;
}

export async function recordLegacyMarzPayWebhook(
  reference: string,
  result: MarzPayCollectionResult,
  identityResolver?: (owner: string) => Promise<VerifiedIdentity>,
): Promise<boolean> {
  const event = result.event_type?.toLowerCase();
  const transaction = result.transaction;
  if (!transaction || transaction.reference !== reference) return false;
  const eventType: NylonPaymentUpdate["event"] | null = event === "collection.completed"
    ? "transaction.successful"
    : event === "collection.failed"
      ? "transaction.failed"
      : event === "collection.cancelled"
        ? "transaction.cancelled"
        : null;
  if (!eventType) return false;
  const status: NylonPaymentUpdate["status"] = eventType === "transaction.successful"
    ? "successful"
    : eventType === "transaction.failed" ? "failed" : "cancelled";
  const update: NylonPaymentUpdate = {
    provider: "marzpay",
    event: eventType,
    reference,
    transactionId: transaction.uuid ?? "",
    amount: transaction.amount?.raw === undefined ? null : Number(transaction.amount.raw),
    currency: transaction.amount?.currency ?? null,
    status,
    type: "collection",
    mode: result.collection?.mode?.toLowerCase() === "sandbox" ? "test" : "live",
    failureReason: undefined,
  };
  const found = await pool.query("SELECT 1 FROM viticket_ticket_payments WHERE reference=$1", [reference]);
  if (!found.rowCount) return false;
  await applyPaymentUpdate(reference, update, identityResolver);
  return true;
}

export async function getTicketPaymentStatus(owner: string, orderId: string): Promise<TicketPaymentStatus> {
  const order = await ownedOrder(owner, orderId);
  let latest = await latestPayment(orderId);
  if (!latest) {
    const meta = order.data.nylonpay ?? order.data.marzpay;
    if (order.status === "confirmed" && meta?.method === "free") {
      return { status: "paid", amount: 0, currency: "UGX", reference: null, message: "Free tickets are confirmed and ready in My tickets." };
    }
    return toStatus(undefined, Number(order.data.total));
  }
  if (["initiating", "processing"].includes(latest.status)) {
    try {
      if (order.data.nylonpay?.reference === latest.reference) {
        const remote = await getNylonTransaction(latest.reference);
        if (remote) await applyPaymentUpdate(latest.reference, updateFromNylonTransaction(remote));
      } else {
        const remote = await getTicketCollectionStatus(latest.reference);
        if (remote) await recordLegacyMarzPayWebhook(latest.reference, remote);
      }
    } catch {
      // A transient provider lookup failure leaves the payment pending; never issue a ticket from it.
    }
    latest = await latestPayment(orderId);
  }
  return toStatus(latest, Number(order.data.total));
}
