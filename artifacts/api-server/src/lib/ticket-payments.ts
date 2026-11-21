import { randomUUID } from "node:crypto";
import type { TicketPaymentStatus } from "@workspace/api-zod";
import { pool } from "@workspace/db";
import { complete, fail, mutateOrder, verifiedClerkIdentity, type TicketPaymentSettlement, type VerifiedIdentity } from "./ticketing";
import {
  assertTicketCollectionReady,
  createTicketCollection,
  getTicketCollectionStatus,
  type MarzPayCollectionResult,
  MarzPayCollectionError,
} from "./marzpay";

type OrderPaymentRow = {
  id: string;
  event_id: string;
  owner: string;
  data: {
    subtotal: number;
    discount: number;
    fee: number;
    total: number;
    travel?: unknown;
    currency: string;
    expiresAt: string;
    eventDate: string;
    marzpay?: { state?: string; reference?: string; transactionId?: string; paymentId?: string; method?: string };
  };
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
    not_started: "Enter your MTN or Airtel number to receive a payment approval prompt.",
    initiating: "Contacting MarzPay. Keep this page open; do not start another payment.",
    processing: "Approve the payment prompt on your phone. Tickets issue after MarzPay confirms payment.",
    paid: row?.message ?? "Payment verified. Your tickets are ready.",
    failed: row?.message ?? "The payment did not complete. You can try again while your hold is active.",
    cancelled: row?.message ?? "The payment was cancelled. You can try again while your hold is active.",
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
    "SELECT id,event_id,owner,data,status,expires_at FROM viticket_orders WHERE id=$1 AND owner=$2",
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

async function updateOrderPaymentMeta(owner: string, orderId: string, payment: PaymentRow) {
  await mutateOrder(owner, orderId, order => {
    const current = (order as unknown as { marzpay?: { state?: string } }).marzpay;
    if (order.status === "confirmed" || current?.state === "paid") return;
    Object.assign(order, {
      marzpay: {
        state: payment.status,
        reference: payment.reference,
        transactionId: payment.provider_transaction_id ?? "",
        paymentId: payment.id,
      },
    });
  });
}

async function markFailed(payment: PaymentRow, status: "failed" | "cancelled", message: string) {
  await mutateOrder(payment.owner, payment.order_id, order => {
    const current = (order as unknown as { marzpay?: { state?: string } }).marzpay;
    if (order.status === "confirmed" || current?.state === "paid") return;
    order.expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();
    Object.assign(order, {
      marzpay: {
        state: status,
        reference: payment.reference,
        transactionId: payment.provider_transaction_id ?? "",
        paymentId: payment.id,
      },
    });
  }, async client => {
    await client.query(
      "UPDATE viticket_ticket_payments SET status=$1,message=$2,updated_at=NOW() WHERE id=$3 AND status IN ('initiating','processing')",
      [status, message, payment.id],
    );
  });
}

export async function startTicketPayment(owner: string, orderId: string, rawPhone: string, callbackUrl: string): Promise<TicketPaymentStatus> {
  const initialOrder = await ownedOrder(owner, orderId);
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
  if (!callbackUrl) fail(503, "A public callback address is required to start a MarzPay payment.");
  const phone = normalizeUgPhone(rawPhone);
  await verifiedClerkIdentity(owner);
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
      "SELECT id,event_id,owner,data,status,expires_at FROM viticket_orders WHERE id=$1 AND owner=$2 FOR UPDATE",
      [orderId, owner],
    );
    const order = orderResult.rows[0];
    if (!order) fail(404, "Booking not found in your account.");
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
    if (order.data.currency !== "UGX") fail(400, "MarzPay ticket payments are available in UGX only.");
    const subtotal = Math.max(0, Number(order.data.subtotal) || 0);
    const discount = Math.min(subtotal, Math.max(0, Number(order.data.discount) || 0));
    const buyerTotal = subtotal - discount;
    const fee = Math.round(buyerTotal * 0.06);
    if (!Number.isSafeInteger(buyerTotal) || buyerTotal < 500 || buyerTotal > 10_000_000) {
      fail(400, "MarzPay accepts ticket totals from UGX 500 to UGX 10,000,000.");
    }
    if (Date.parse(order.data.eventDate) <= Date.now()) fail(409, "This event has already started.");

    const reference = randomUUID();
    const paymentId = randomUUID();
    const extendedExpiry = new Date(Date.now() + 24 * 60 * 60_000).toISOString();
    order.data = { ...order.data, fee, total: buyerTotal };
    const stored = {
      ...order.data,
      expiresAt: extendedExpiry,
      marzpay: { state: "initiating", reference, transactionId: "", paymentId },
    };
    await client.query(
      "INSERT INTO viticket_ticket_payments(id,order_id,reference,status,amount,currency,message) VALUES($1,$2,$3,'initiating',$4,'UGX',$5)",
      [paymentId, orderId, reference, buyerTotal, "Waiting for MarzPay to start the mobile money request."],
    );
    await client.query("UPDATE viticket_orders SET data=$1,expires_at=$2 WHERE id=$3 AND owner=$4", [JSON.stringify(stored), extendedExpiry, orderId, owner]);
    await client.query("COMMIT");
    payment = {
      id: paymentId, order_id: orderId, reference, provider_transaction_id: null,
      status: "initiating", amount: buyerTotal, currency: "UGX",
      message: "Contacting MarzPay.", created_at: new Date(), updated_at: new Date(), owner,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  try {
    const started = await createTicketCollection({
      amount: payment.amount, phone, reference: payment.reference, callbackUrl,
    });
    const changed = await pool.query<PaymentRow>(
      `UPDATE viticket_ticket_payments p SET provider_transaction_id=$1,
       status=CASE WHEN status='paid' THEN 'paid' ELSE 'processing' END,
       message=CASE WHEN status='paid' THEN message ELSE 'Approve the mobile money prompt on your phone.' END,
       updated_at=NOW()
       FROM viticket_orders o WHERE p.id=$2 AND p.order_id=o.id
       RETURNING p.id,p.order_id,p.reference,p.provider_transaction_id,p.status,p.amount,p.currency,p.message,p.created_at,p.updated_at,o.owner`,
      [started.transactionId, payment.id],
    );
    if (changed.rows[0]) {
      payment = changed.rows[0];
      await updateOrderPaymentMeta(owner, orderId, payment);
    }
  } catch (error) {
    if (error instanceof MarzPayCollectionError && !error.uncertain) {
      await markFailed(payment, "failed", error.message);
    }
    // Timeouts or malformed success responses are ambiguous. Keep the same
    // reference active; polling can reconcile it without risking a second charge.
  }

  const latest = await latestPayment(orderId);
  return toStatus(latest, payment.amount);
}

async function applyCollectionResult(
  reference: string,
  result: MarzPayCollectionResult,
  identityResolver: (owner: string) => Promise<VerifiedIdentity> = verifiedClerkIdentity,
) {
  const transaction = result.transaction;
  if (transaction?.reference !== reference) return;
  const paymentResult = await pool.query<PaymentRow>(
    `SELECT p.id,p.order_id,p.reference,p.provider_transaction_id,p.status,p.amount,p.currency,p.message,p.created_at,p.updated_at,o.owner
     FROM viticket_ticket_payments p JOIN viticket_orders o ON o.id=p.order_id WHERE p.reference=$1`,
    [reference],
  );
  const payment = paymentResult.rows[0];
  if (!payment || ["paid", "failed", "cancelled"].includes(payment.status)) return;
  const type = result.event_type?.toLowerCase() ?? "";
  if (!["collection.completed", "collection.failed", "collection.cancelled"].includes(type)) return;
  const transactionAmount = Number(transaction.amount?.raw);
  const collectionAmount = result.collection?.amount?.raw;
  if (transactionAmount !== Number(payment.amount) || transaction.amount?.currency !== "UGX" ||
    (collectionAmount !== undefined && Number(collectionAmount) !== Number(payment.amount)) ||
    (result.collection?.amount?.currency && result.collection.amount.currency !== "UGX")) {
    fail(400, "MarzPay payment amount or currency did not match the booking.");
  }
  if (result.collection?.mode?.toLowerCase() === "sandbox") fail(400, "Sandbox payments cannot issue tickets.");

  if (type === "collection.completed") {
    if (transaction.status?.toLowerCase() !== "completed" || !transaction.uuid) {
      fail(400, "MarzPay did not confirm a completed ticket payment.");
    }
    const identity = await identityResolver(payment.owner);
    const settlement: TicketPaymentSettlement = {
      paymentId: payment.id,
      reference,
      transactionId: transaction.uuid,
    };
    await complete(payment.owner, payment.order_id, {
      name: identity.name, email: identity.email, phone: "",
    }, async () => identity, settlement);
    return;
  }

  const status = type === "collection.cancelled" ? "cancelled" : "failed";
  await markFailed(payment, status, status === "cancelled"
    ? "The mobile money request was cancelled. You can retry while the ticket hold is active."
    : "MarzPay reported that this payment failed. You can retry while the ticket hold is active.");
}

export async function recordTicketPaymentWebhook(
  reference: string,
  result: MarzPayCollectionResult,
  identityResolver?: (owner: string) => Promise<VerifiedIdentity>,
): Promise<boolean> {
  const found = await pool.query("SELECT 1 FROM viticket_ticket_payments WHERE reference=$1", [reference]);
  if (!found.rowCount) return false;
  await applyCollectionResult(reference, result, identityResolver);
  return true;
}

export async function getTicketPaymentStatus(owner: string, orderId: string): Promise<TicketPaymentStatus> {
  const order = await ownedOrder(owner, orderId);
  let latest = await latestPayment(orderId);
  if (!latest) {
    const meta = order.data.marzpay;
    if (order.status === "confirmed" && meta?.method === "free") {
      return { status: "paid", amount: 0, currency: "UGX", reference: null, message: "Free tickets are confirmed and ready in My tickets." };
    }
    return toStatus(undefined, Number(order.data.total));
  }
  if (["initiating", "processing"].includes(latest.status)) {
    try {
      const remote = await getTicketCollectionStatus(latest.reference);
      if (remote) await applyCollectionResult(latest.reference, remote);
    } catch {
      // A transient provider lookup failure leaves the payment pending; never issue a ticket from it.
    }
    latest = await latestPayment(orderId);
  }
  return toStatus(latest, Number(order.data.total));
}
