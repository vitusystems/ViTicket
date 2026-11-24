import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { reserve, saveEvent } from "./ticketing";
import { recordTicketPaymentWebhook } from "./ticket-payments";
import type { NylonPaymentUpdate } from "./nylonpay";

const prefix = `payment_test_${randomUUID()}`;
const organizer = `${prefix}_organizer`;
const buyer = `${prefix}_buyer`;
const identityResolver = async () => ({ email: "buyer@example.com", name: "Verified buyer" });
const future = new Date(Date.now() + 7 * 86400_000).toISOString();
const payments: { id: string; reference: string; orderId: string; amount: number }[] = [];
const eventIds: string[] = [];
try {
  await pool.query("INSERT INTO viticket_accounts(id,role) VALUES($1,'organizer'),($2,'buyer')", [organizer, buyer]);
  await pool.query("UPDATE viticket_accounts SET service_fee_basis_points=250 WHERE id=$1", [organizer]);
  const event = await saveEvent(organizer, {
    title: "Payment callback test", description: "Isolated payment test", category: "Music",
    city: "Kampala", venue: "Test venue", startsAt: future, price: 1000,
    vipPrice: 1500, capacity: 4, seated: false,
  });
  eventIds.push(event.id);
  const first = await reserve(buyer, { eventId: event.id, tier: "Regular", quantity: 1 });
  assert.equal(first.fee, 25);
  assert.equal(first.serviceFeePercent, 2.5);
  await pool.query("UPDATE viticket_accounts SET service_fee_basis_points=0 WHERE id=$1", [organizer]);
  const firstPayment = { id: randomUUID(), reference: randomUUID(), orderId: first.id, amount: first.total };
  payments.push(firstPayment);
  await pool.query(
    "INSERT INTO viticket_ticket_payments(id,order_id,reference,status,amount,currency) VALUES($1,$2,$3,'processing',$4,'UGX')",
    [firstPayment.id, firstPayment.orderId, firstPayment.reference, firstPayment.amount],
  );

  const mismatch: NylonPaymentUpdate = {
    provider: "nylonpay",
    event: "transaction.successful",
    transactionId: randomUUID(),
    reference: firstPayment.reference,
    amount: firstPayment.amount - 1,
    currency: "UGX",
    status: "successful",
    type: "collection",
    mode: "live",
  };
  await assert.rejects(
    recordTicketPaymentWebhook(firstPayment.reference, mismatch, identityResolver),
    (error: unknown) => (error as { status?: number }).status === 400,
    "A callback with the wrong amount must not issue tickets.",
  );

  const completed: NylonPaymentUpdate = {
    provider: "nylonpay",
    event: "transaction.successful",
    transactionId: `nylon-${randomUUID()}`,
    reference: firstPayment.reference,
    amount: firstPayment.amount,
    currency: "UGX",
    status: "successful",
    type: "collection",
    mode: "live",
  };
  assert.equal(await recordTicketPaymentWebhook(firstPayment.reference, completed, identityResolver), true);
  assert.equal(await recordTicketPaymentWebhook(firstPayment.reference, completed, identityResolver), true);
  const paid = await pool.query<{ status: string; ticket_count: number; fee: number; service_fee_percent: string }>(
    `SELECT p.status,jsonb_array_length(o.data->'tickets')::integer AS ticket_count,
       (o.data->>'fee')::integer AS fee,(o.data->>'serviceFeePercent')::numeric AS service_fee_percent
     FROM viticket_ticket_payments p JOIN viticket_orders o ON o.id=p.order_id WHERE p.id=$1`,
    [firstPayment.id],
  );
  assert.deepEqual(paid.rows[0], { status: "paid", ticket_count: 1, fee: 25, service_fee_percent: "2.5" }, "Paid orders retain their original fee rate after a setting changes.");

  const second = await reserve(buyer, { eventId: event.id, tier: "VIP", quantity: 1 });
  assert.equal(second.fee, 0, "A new reservation uses the organizer's newly waived service fee.");
  const secondPayment = { id: randomUUID(), reference: randomUUID(), orderId: second.id, amount: second.total };
  payments.push(secondPayment);
  await pool.query(
    "INSERT INTO viticket_ticket_payments(id,order_id,reference,status,amount,currency) VALUES($1,$2,$3,'processing',$4,'UGX')",
    [secondPayment.id, secondPayment.orderId, secondPayment.reference, secondPayment.amount],
  );
  const failed: NylonPaymentUpdate = {
    provider: "nylonpay",
    event: "transaction.failed",
    transactionId: randomUUID(),
    reference: secondPayment.reference,
    amount: secondPayment.amount,
    currency: "UGX",
    status: "failed",
    type: "collection",
    mode: "live",
  };
  await recordTicketPaymentWebhook(secondPayment.reference, failed, identityResolver);
  const rejectedPayment = await pool.query<{ status: string; tickets: unknown[] }>(
    "SELECT p.status,o.data->'tickets' AS tickets FROM viticket_ticket_payments p JOIN viticket_orders o ON o.id=p.order_id WHERE p.id=$1",
    [secondPayment.id],
  );
  assert.equal(rejectedPayment.rows[0].status, "failed");
  assert.deepEqual(rejectedPayment.rows[0].tickets, []);
  process.stdout.write("PASS: signed-provider result handling rejects amount mismatches, issues once on duplicate success, and leaves failed payments without tickets.\n");
} finally {
  await pool.query("DELETE FROM viticket_ticket_payments WHERE order_id=ANY($1::text[])", [payments.map(payment => payment.orderId)]);
  await pool.query("DELETE FROM viticket_orders WHERE owner=$1", [buyer]);
  await pool.query("DELETE FROM viticket_events WHERE id=ANY($1::text[])", [eventIds]);
  await pool.query("DELETE FROM viticket_accounts WHERE id=ANY($1::text[])", [[organizer, buyer]]);
  await pool.end();
}
