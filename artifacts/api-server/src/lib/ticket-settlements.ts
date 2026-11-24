import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { fail } from "./errors";
import { encryptSecureData } from "./secure-data";
import { logger } from "./logger";

type QueryResult = { rowCount: number | null; rows: Record<string, unknown>[] };
type SettlementClient = { query: (sql: string, values?: unknown[]) => Promise<QueryResult> };

export const REFUND_WINDOW_DAYS = 30;
export const CHECK_IN_GRACE_HOURS = 24;

export function splitAmountByTicket(amount: number, count: number): number[] {
  if (!Number.isSafeInteger(amount) || amount < 0 || !Number.isInteger(count) || count < 1) {
    throw new Error("Ticket settlement amounts must be non-negative whole numbers.");
  }
  const each = Math.floor(amount / count);
  const remainder = amount % count;
  return Array.from({ length: count }, (_, index) => each + (index < remainder ? 1 : 0));
}

export async function createPaidTicketSettlements(
  client: SettlementClient,
  input: {
    orderId: string;
    eventId: string;
    eventDate: string;
    organizerId: string;
    buyerId: string;
    ticketIds: string[];
    amount: number;
    serviceFee: number;
  },
) {
  if (input.amount <= 0 || input.ticketIds.length === 0) return;
  const amounts = splitAmountByTicket(input.amount, input.ticketIds.length);
  const fees = splitAmountByTicket(Math.min(input.amount, Math.max(0, input.serviceFee)), input.ticketIds.length);
  const eventDate = new Date(input.eventDate);
  if (!Number.isFinite(eventDate.getTime())) throw new Error("The event date is invalid for ticket settlement.");
  const refundDeadline = new Date(eventDate.getTime() + REFUND_WINDOW_DAYS * 24 * 60 * 60_000);
  for (let index = 0; index < input.ticketIds.length; index += 1) {
    const amount = amounts[index];
    const fee = Math.min(amount, fees[index]);
    await client.query(
      `INSERT INTO viticket_ticket_settlements
       (id,ticket_id,order_id,event_id,organizer_id,buyer_id,amount,service_fee,organizer_amount,event_date,refund_deadline,status)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'awaiting_event')
       ON CONFLICT(ticket_id) DO NOTHING`,
      [
        randomUUID(), input.ticketIds[index], input.orderId, input.eventId, input.organizerId,
        input.buyerId, amount, fee, amount - fee, eventDate.toISOString(), refundDeadline.toISOString(),
      ],
    );
  }
}

function normalizeUgPhone(value: string) {
  const digits = value.replace(/\D/g, "");
  const local = digits.startsWith("256") ? digits.slice(3) : digits.startsWith("0") ? digits.slice(1) : digits;
  if (!/^[37]\d{8}$/.test(local)) fail(400, "Enter a valid Ugandan mobile-money number.");
  return `+256${local}`;
}

export async function releaseUnusedTicketToOrganizer(owner: string, ticketId: string) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const found = await client.query(
      `SELECT s.id,s.status,s.event_date,s.refund_deadline,s.ticket_id,o.data
       FROM viticket_ticket_settlements s
       JOIN viticket_orders o ON o.id=s.order_id
       WHERE s.ticket_id=$1 AND s.buyer_id=$2
       FOR UPDATE OF s,o`,
      [ticketId, owner],
    );
    const row = found.rows[0] as {
      id: string; status: string; event_date: Date; refund_deadline: Date;
      ticket_id: string; data: { tickets?: { id: string; checkedIn?: boolean }[] };
    } | undefined;
    if (!row) fail(404, "Ticket settlement not found in your account.");
    if (["organizer_eligible", "organizer_processing", "organizer_paid", "legacy_settled"].includes(row.status)) {
      await client.query("COMMIT");
      return row.status;
    }
    const eventDate = new Date(row.event_date).getTime();
    const now = Date.now();
    if (now <= eventDate + CHECK_IN_GRACE_HOURS * 60 * 60_000) {
      fail(409, "You can choose after the event's check-in window has closed.");
    }
    if (now >= new Date(row.refund_deadline).getTime()) {
      fail(409, "The 30-day return window has ended; the ticket is being returned to the buyer.");
    }
    if (row.data.tickets?.some(ticket => ticket.id === ticketId && ticket.checkedIn)) {
      fail(409, "A checked-in ticket is already eligible for the organizer.");
    }
    if (!["awaiting_event", "held"].includes(row.status)) {
      fail(409, "This ticket can no longer be released to the organizer.");
    }
    await client.query(
      `UPDATE viticket_ticket_settlements
       SET status='organizer_eligible',updated_at=NOW()
       WHERE id=$1 AND status IN ('awaiting_event','held')`,
      [row.id],
    );
    await client.query("COMMIT");
    return "organizer_eligible";
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function saveTicketRefundNumber(owner: string, orderId: string, rawPhone: string) {
  const phone = normalizeUgPhone(rawPhone);
  const ciphertext = encryptSecureData({ phone });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const order = await client.query(
      "SELECT id FROM viticket_orders WHERE id=$1 AND owner=$2 FOR UPDATE",
      [orderId, owner],
    );
    if (!order.rows[0]) fail(404, "Booking not found in your account.");
    const eligible = await client.query(
      `SELECT status FROM viticket_ticket_settlements
       WHERE order_id=$1 AND buyer_id=$2
         AND status IN ('awaiting_event','held','refund_number_required','refund_due','refund_processing')
       FOR UPDATE`,
      [orderId, owner],
    );
    if (!eligible.rowCount) fail(409, "There are no unused tickets needing a refund destination.");
    if (eligible.rows.some(row => row.status === "refund_processing")) {
      fail(409, "A ticket return is already being processed; wait for its final status before changing the number.");
    }
    const payment = await client.query(
      `UPDATE viticket_ticket_payments
       SET refund_phone_ciphertext=$1,updated_at=NOW()
       WHERE id=(SELECT id FROM viticket_ticket_payments
                 WHERE order_id=$2 AND status='paid'
                 ORDER BY created_at DESC LIMIT 1)
       RETURNING id`,
      [ciphertext, orderId],
    );
    if (!payment.rowCount) fail(409, "A confirmed paid ticket booking is required.");
    await client.query(
      `UPDATE viticket_ticket_settlements
       SET status='refund_due',refund_retry_at=COALESCE(refund_retry_at,NOW()),updated_at=NOW()
       WHERE order_id=$1 AND buyer_id=$2 AND status='refund_number_required' AND refund_deadline<=NOW()`,
      [orderId, owner],
    );
    await client.query("COMMIT");
    return { message: "Your mobile-money refund number was saved securely." };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function promoteMatureNoShows() {
  const held = await pool.query(
    `UPDATE viticket_ticket_settlements
     SET status='held',updated_at=NOW()
     WHERE status='awaiting_event' AND event_date<NOW()-INTERVAL '24 hours'`,
  );
  const due = await pool.query(
    `UPDATE viticket_ticket_settlements s
     SET status=CASE
       WHEN EXISTS (SELECT 1 FROM viticket_ticket_payments p
                    WHERE p.order_id=s.order_id AND p.refund_phone_ciphertext IS NOT NULL)
         THEN 'refund_due'
       ELSE 'refund_number_required'
     END,
     refund_retry_at=CASE
       WHEN EXISTS (SELECT 1 FROM viticket_ticket_payments p
                    WHERE p.order_id=s.order_id AND p.refund_phone_ciphertext IS NOT NULL)
         THEN NOW()
       ELSE NULL
     END,
     updated_at=NOW()
     WHERE s.status='held' AND s.refund_deadline<=NOW()`,
  );
  return { held: held.rowCount ?? 0, due: due.rowCount ?? 0 };
}

export async function backfillLegacyTicketSettlements() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["viticket-ticket-settlement-backfill"]);
    let control = await client.query("SELECT value FROM viticket_ticket_settlement_control WHERE key='legacy_cutoff'");
    if (control.rows[0]) {
      await client.query("COMMIT");
      return 0;
    }
    const cutoff = new Date().toISOString();
    await client.query(
      "INSERT INTO viticket_ticket_settlement_control(key,value) VALUES('legacy_cutoff',$1)",
      [cutoff],
    );
    const legacy = await client.query(
      `SELECT o.id,o.owner,o.event_id,o.data,e.owner AS organizer_id,p.amount
       FROM viticket_orders o
       JOIN viticket_events e ON e.id=o.event_id
       JOIN LATERAL (
         SELECT id,amount,created_at FROM viticket_ticket_payments
         WHERE order_id=o.id AND status='paid' AND amount>0
         ORDER BY created_at DESC LIMIT 1
       ) p ON p.created_at<$1
       WHERE o.status='confirmed' AND e.owner IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM viticket_ticket_settlements s WHERE s.order_id=o.id)
       ORDER BY o.created_at ASC
       FOR UPDATE OF o`,
      [cutoff],
    );
    const newIds: string[] = [];
    for (const raw of legacy.rows) {
      const row = raw as {
        id: string; owner: string; event_id: string; organizer_id: string;
        data: { eventDate?: string; tickets?: { id: string; checkedIn?: boolean }[]; total?: number; fee?: number };
      };
      const ticketIds = row.data.tickets?.map(ticket => ticket.id) ?? [];
      if (!ticketIds.length) continue;
      const eventDate = new Date(row.data.eventDate ?? "");
      if (!Number.isFinite(eventDate.getTime())) continue;
      await createPaidTicketSettlements(client, {
        orderId: row.id,
        eventId: row.event_id,
        eventDate: eventDate.toISOString(),
        organizerId: row.organizer_id,
        buyerId: row.owner,
        ticketIds,
        amount: Math.max(0, Number(row.data.total) || 0),
        serviceFee: Math.max(0, Number(row.data.fee) || 0),
      });
      newIds.push(row.id);
      await client.query(
        `UPDATE viticket_ticket_settlements
         SET legacy=true,
             status=CASE
               WHEN ticket_id IN (
                 SELECT t->>'id' FROM viticket_orders o
                 CROSS JOIN LATERAL jsonb_array_elements(o.data->'tickets') t
                 WHERE o.id=$1 AND COALESCE((t->>'checkedIn')::boolean,false)=true
               ) THEN 'organizer_eligible'
               WHEN event_date<=NOW()-INTERVAL '30 days' THEN 'refund_number_required'
               WHEN event_date<=NOW()-INTERVAL '24 hours' THEN 'held'
               ELSE 'awaiting_event'
             END,
             updated_at=NOW()
         WHERE order_id=$1`,
        [row.id],
      );
    }
    const priorPayouts = await client.query(
      `SELECT id,organizer_id,amount,status
       FROM viticket_payout_requests
       WHERE created_at<$1 AND status IN ('processing','paid')
       ORDER BY created_at ASC,id ASC`,
      [cutoff],
    );
    for (const payout of priorPayouts.rows as {
      id: string; organizer_id: string; amount: number; status: "processing" | "paid";
    }[]) {
      let remaining = Number(payout.amount);
      const shares = await client.query(
        `SELECT id,organizer_amount
         FROM viticket_ticket_settlements
         WHERE organizer_id=$1 AND legacy=true AND status NOT IN ('legacy_settled','organizer_processing')
         ORDER BY created_at ASC,ticket_id ASC
         FOR UPDATE`,
        [payout.organizer_id],
      );
      for (const share of shares.rows as { id: string; organizer_amount: number }[]) {
        if (remaining <= 0) break;
        await client.query(
          `UPDATE viticket_ticket_settlements
           SET status=$1,payout_request_id=$2,updated_at=NOW()
           WHERE id=$3`,
          [
            payout.status === "paid" ? "legacy_settled" : "organizer_processing",
            payout.status === "processing" ? payout.id : null,
            share.id,
          ],
        );
        remaining = Math.max(0, remaining - Number(share.organizer_amount));
      }
    }
    await client.query("COMMIT");
    if (newIds.length) logger.info({ count: newIds.length }, "Backfilled legacy paid ticket settlements");
    return newIds.length;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function organizerSettlementBalances(organizerId: string, eventId?: string) {
  const result = await pool.query<{ paid: string; held: string; available: string }>(
    `SELECT
       COALESCE(SUM(amount) FILTER (WHERE status<>'refunded'),0)::text AS paid,
       COALESCE(SUM(amount) FILTER (WHERE status IN ('awaiting_event','held','refund_due','refund_processing','refund_number_required')),0)::text AS held,
       COALESCE(SUM(organizer_amount) FILTER (WHERE status='organizer_eligible'),0)::text AS available
     FROM viticket_ticket_settlements
     WHERE organizer_id=$1 AND ($2::text IS NULL OR event_id=$2)`,
    [organizerId, eventId ?? null],
  );
  const row = result.rows[0];
  return {
    paidSales: Number(row?.paid ?? 0),
    heldAmount: Number(row?.held ?? 0),
    available: Number(row?.available ?? 0),
  };
}
