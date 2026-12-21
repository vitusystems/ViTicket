import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { reserve, saveEvent } from "./ticketing";
import { recordTicketPaymentWebhook } from "./ticket-payments";
import { recordOrganizerPayoutUpdate, reserveEligibleOrganizerPayout } from "./organizer-payouts";
import { recordTicketRefundPayoutUpdate } from "./ticket-refund-payouts";
import { promoteMatureNoShows, releaseUnusedTicketToOrganizer, saveTicketRefundNumber } from "./ticket-settlements";
import { deleteAccountAndData } from "./account-deletion";
import type { NylonPaymentUpdate } from "./nylonpay";

const prefix = `ticket_return_test_${randomUUID()}`;
const organizer = `${prefix}_organizer`;
const buyer = `${prefix}_buyer`;
const future = new Date(Date.now() + 7 * 86_400_000).toISOString();
const eventIds: string[] = [];
const orderIds: string[] = [];
const paymentIds: string[] = [];
const refundPayoutIds: string[] = [];
const organizerPayoutIds: string[] = [];
const reservationSettlementIds: string[] = [];
const previousSessionSecret = process.env.SESSION_SECRET;
process.env.SESSION_SECRET ??= randomUUID();

function payoutUpdate(reference: string, amount: number, event: "successful" | "failed"): NylonPaymentUpdate {
  return {
    provider: "nylonpay",
    event: event === "successful" ? "transaction.successful" : "transaction.failed",
    reference,
    transactionId: `nylon-${randomUUID()}`,
    amount,
    currency: "UGX",
    status: event,
    type: "payout",
    mode: "test",
  };
}

try {
  await pool.query("INSERT INTO viticket_accounts(id,role) VALUES($1,'organizer'),($2,'buyer')", [organizer, buyer]);
  const event = await saveEvent(organizer, {
    title: "Ticket return test", description: "Settlement lifecycle integration test", category: "Music",
    city: "Kampala", venue: "Test venue", startsAt: future, price: 1000,
    vipPrice: 1500, capacity: 10, seated: false,
  });
  eventIds.push(event.id);
  const order = await reserve(buyer, { eventId: event.id, tier: "Regular", quantity: 5 });
  orderIds.push(order.id);
  const paymentId = randomUUID();
  const collectionReference = randomUUID();
  paymentIds.push(paymentId);
  await pool.query(
    `INSERT INTO viticket_ticket_payments(id,order_id,reference,status,amount,currency)
     VALUES($1,$2,$3,'processing',$4,'UGX')`,
    [paymentId, order.id, collectionReference, order.total],
  );
  assert.equal(await recordTicketPaymentWebhook(collectionReference, {
    provider: "nylonpay",
    event: "transaction.successful",
    reference: collectionReference,
    transactionId: `collection-${randomUUID()}`,
    amount: order.total,
    currency: "UGX",
    status: "successful",
    type: "collection",
    mode: "test",
  }, async () => ({ email: "buyer@example.com", name: "Ticket buyer" })), true);

  const rows = await pool.query<{ id: string; ticket_id: string; organizer_amount: number; amount: number }>(
    `SELECT id,ticket_id,organizer_amount,amount
     FROM viticket_ticket_settlements WHERE order_id=$1 ORDER BY created_at,ticket_id`,
    [order.id],
  );
  assert.equal(rows.rows.length, 5);
  assert.ok(rows.rows.every(row => row.amount === 1000 && row.organizer_amount === 940));

  const refundSuccess = rows.rows[0];
  const refundSuccessId = randomUUID();
  const refundSuccessReference = randomUUID();
  refundPayoutIds.push(refundSuccessId);
  await pool.query("UPDATE viticket_ticket_settlements SET status='refund_processing' WHERE id=$1", [refundSuccess.id]);
  await pool.query(
    `INSERT INTO viticket_ticket_refund_payouts(id,settlement_id,reference,amount,currency,status)
     VALUES($1,$2,$3,1000,'UGX','processing')`,
    [refundSuccessId, refundSuccess.id, refundSuccessReference],
  );
  await assert.rejects(
    recordTicketRefundPayoutUpdate(payoutUpdate(refundSuccessReference, 999, "successful")),
    (error: unknown) => (error as { status?: number }).status === 400,
    "A return with the wrong amount must not complete.",
  );
  const success = payoutUpdate(refundSuccessReference, 1000, "successful");
  assert.equal(await recordTicketRefundPayoutUpdate(success), true);
  assert.equal(await recordTicketRefundPayoutUpdate(success), true, "A duplicate signed success callback is idempotent.");
  const refunded = await pool.query<{ status: string }>(
    "SELECT status FROM viticket_ticket_settlements WHERE id=$1",
    [refundSuccess.id],
  );
  assert.equal(refunded.rows[0]?.status, "refunded");

  const refundFailure = rows.rows[1];
  const refundFailureId = randomUUID();
  const refundFailureReference = randomUUID();
  refundPayoutIds.push(refundFailureId);
  await pool.query("UPDATE viticket_ticket_settlements SET status='refund_processing' WHERE id=$1", [refundFailure.id]);
  await pool.query(
    `INSERT INTO viticket_ticket_refund_payouts(id,settlement_id,reference,amount,currency,status)
     VALUES($1,$2,$3,1000,'UGX','processing')`,
    [refundFailureId, refundFailure.id, refundFailureReference],
  );
  await recordTicketRefundPayoutUpdate(payoutUpdate(refundFailureReference, 1000, "failed"));
  const retry = await pool.query<{ status: string; refund_retry_at: Date }>(
    "SELECT status,refund_retry_at FROM viticket_ticket_settlements WHERE id=$1",
    [refundFailure.id],
  );
  assert.equal(retry.rows[0]?.status, "refund_due");
  assert.ok(new Date(retry.rows[0].refund_retry_at).getTime() > Date.now(), "Failed returns stay held and wait before retry.");

  await pool.query(
    `UPDATE viticket_ticket_settlements
     SET status='held',event_date=NOW()-INTERVAL '2 days',refund_deadline=NOW()+INTERVAL '28 days'
     WHERE id=$1`,
    [rows.rows[2].id],
  );
  assert.equal(await releaseUnusedTicketToOrganizer(buyer, rows.rows[2].ticket_id), "organizer_eligible");
  assert.equal(await releaseUnusedTicketToOrganizer(buyer, rows.rows[2].ticket_id), "organizer_eligible", "A repeated release request is idempotent.");

  for (const [settlement, result] of [[rows.rows[2], "successful"], [rows.rows[3], "failed"]] as const) {
    const id = randomUUID();
    const reference = randomUUID();
    organizerPayoutIds.push(id);
    await pool.query(
      `INSERT INTO viticket_payout_requests(id,organizer_id,amount,currency,phone,reference,status)
       VALUES($1,$2,$3,'UGX','+256700000000',$4,'processing')`,
      [id, organizer, settlement.organizer_amount, reference],
    );
    await pool.query(
      `UPDATE viticket_ticket_settlements
       SET status='organizer_processing',payout_request_id=$1 WHERE id=$2`,
      [id, settlement.id],
    );
    await recordOrganizerPayoutUpdate(payoutUpdate(reference, settlement.organizer_amount, result));
    const expected = result === "successful" ? "organizer_paid" : "organizer_eligible";
    const state = await pool.query<{ status: string; payout_request_id: string | null }>(
      "SELECT status,payout_request_id FROM viticket_ticket_settlements WHERE id=$1",
      [settlement.id],
    );
    assert.equal(state.rows[0]?.status, expected);
    assert.equal(state.rows[0]?.payout_request_id, null);
  }

  const reservationSettlements = [
    { id: randomUUID(), ticketId: `${prefix}_available_a`, amount: 3_000, status: "organizer_eligible" },
    { id: randomUUID(), ticketId: `${prefix}_available_b`, amount: 3_000, status: "organizer_eligible" },
    { id: randomUUID(), ticketId: `${prefix}_held`, amount: 9_000, status: "held" },
  ];
  reservationSettlementIds.push(...reservationSettlements.map(item => item.id));
  for (const item of reservationSettlements) {
    await pool.query(
      `INSERT INTO viticket_ticket_settlements
       (id,ticket_id,order_id,event_id,organizer_id,buyer_id,amount,service_fee,organizer_amount,event_date,refund_deadline,status)
       VALUES($1,$2,$3,$4,$5,$6,$7,0,$7,$8,$9,$10)`,
      [item.id, `${prefix}_${item.ticketId}`, order.id, event.id, organizer, buyer, item.amount, future, future, item.status],
    );
  }
  const [manualReservation, automaticReservation] = await Promise.all([
    reserveEligibleOrganizerPayout(organizer, "manual", "+256700000001"),
    reserveEligibleOrganizerPayout(organizer, "automatic", "+256700000001"),
  ]);
  assert.equal(Number(Boolean(manualReservation)) + Number(Boolean(automaticReservation)), 1, "Concurrent manual and automatic payouts can reserve eligible proceeds only once.");
  const reservedPayout = manualReservation ?? automaticReservation!;
  organizerPayoutIds.push(reservedPayout.id);
  assert.equal(Number(reservedPayout.amount), 6_000, "Only the two eligible ticket shares are included.");
  assert.ok(["manual", "automatic"].includes(reservedPayout.mode));
  const reservedState = await pool.query<{ status: string; payout_request_id: string | null }>(
    "SELECT status,payout_request_id FROM viticket_ticket_settlements WHERE id=ANY($1::text[]) ORDER BY id",
    [reservationSettlementIds],
  );
  const eligibleStates = reservedState.rows.filter(row => row.status === "organizer_processing" && row.payout_request_id === reservedPayout.id);
  assert.equal(eligibleStates.length, 2);
  const heldState = await pool.query<{ status: string }>(
    "SELECT status FROM viticket_ticket_settlements WHERE id=$1",
    [reservationSettlements[2].id],
  );
  assert.equal(heldState.rows[0]?.status, "held", "Held no-show proceeds cannot be reserved by either payout mode.");
  assert.equal(
    await reserveEligibleOrganizerPayout(organizer, reservedPayout.mode === "manual" ? "automatic" : "manual", "+256700000001"),
    null,
    "A second payout path cannot reuse funds while the first transfer is processing.",
  );
  const paidReservation = await recordOrganizerPayoutUpdate(payoutUpdate(reservedPayout.reference, Number(reservedPayout.amount), "successful"));
  assert.equal(paidReservation, true);
  const settledState = await pool.query<{ status: string }>(
    "SELECT status FROM viticket_ticket_settlements WHERE id=ANY($1::text[])",
    [reservationSettlementIds.slice(0, 2)],
  );
  assert.ok(settledState.rows.every(row => row.status === "organizer_paid"), "Provider reconciliation releases reserved shares only after confirmed payment.");

  await pool.query(
    `UPDATE viticket_ticket_settlements
     SET status='held',event_date=NOW()-INTERVAL '31 days',refund_deadline=NOW()-INTERVAL '1 day'
     WHERE id=$1`,
    [rows.rows[4].id],
  );
  await promoteMatureNoShows();
  const numberRequired = await pool.query<{ status: string }>(
    "SELECT status FROM viticket_ticket_settlements WHERE id=$1",
    [rows.rows[4].id],
  );
  assert.equal(numberRequired.rows[0]?.status, "refund_number_required");
  await saveTicketRefundNumber(buyer, order.id, "0770123456");
  const savedNumber = await pool.query<{ status: string; refund_phone_ciphertext: string }>(
    `SELECT s.status,p.refund_phone_ciphertext
     FROM viticket_ticket_settlements s
     JOIN viticket_ticket_payments p ON p.order_id=s.order_id
     WHERE s.id=$1`,
    [rows.rows[4].id],
  );
  assert.equal(savedNumber.rows[0]?.status, "refund_due");
  assert.ok(savedNumber.rows[0]?.refund_phone_ciphertext);
  assert.equal(savedNumber.rows[0]?.refund_phone_ciphertext.includes("0770123456"), false, "Refund destinations are stored encrypted.");
  await assert.rejects(
    deleteAccountAndData(buyer, async () => { throw new Error("Account deletion must wait for held ticket funds."); }),
    (error: unknown) => (error as { status?: number }).status === 409,
    "An account with outstanding ticket funds cannot erase the refund obligation.",
  );

  process.stdout.write("PASS: ticket returns validate amounts, settle once, retry failures while held, and reconcile organizer shares.\n");
} finally {
  await pool.query("DELETE FROM viticket_ticket_refund_payouts WHERE id=ANY($1::text[])", [refundPayoutIds]);
  await pool.query("DELETE FROM viticket_payout_requests WHERE id=ANY($1::text[])", [organizerPayoutIds]);
  await pool.query("DELETE FROM viticket_ticket_settlements WHERE order_id=ANY($1::text[])", [orderIds]);
  await pool.query("DELETE FROM viticket_ticket_payments WHERE order_id=ANY($1::text[])", [orderIds]);
  await pool.query("DELETE FROM viticket_orders WHERE id=ANY($1::text[])", [orderIds]);
  await pool.query("DELETE FROM viticket_events WHERE id=ANY($1::text[])", [eventIds]);
  await pool.query("DELETE FROM viticket_accounts WHERE id=ANY($1::text[])", [[organizer, buyer]]);
  if (previousSessionSecret === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = previousSessionSecret;
  await pool.end();
}
