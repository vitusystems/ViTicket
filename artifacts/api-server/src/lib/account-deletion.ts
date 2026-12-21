import { pool } from "@workspace/db";
import { logger } from "./logger";
import { decryptKyc } from "./kyc";
import { deletePrivateObject } from "./objectStorage";
import { fail } from "./ticketing";

type DeleteIdentity = (userId: string) => Promise<unknown>;
type OwnedEventRow = { id: string; data: { image?: unknown } };
type OrganizerApplicationRow = { id: string; data: { encryptedKyc?: string } };
type DeletionRequestCompletion = { requestId: string; completedBy: string };

function addObjectPath(paths: Set<string>, value: unknown) {
  if (typeof value === "string" && /^\/objects\/(?:organizer-kyc|event-flyers)\/[0-9a-f-]{36}$/i.test(value)) {
    paths.add(value);
  }
}

export async function deleteAccountAndData(
  owner: string,
  deleteIdentity: DeleteIdentity,
  completion?: DeletionRequestCompletion,
): Promise<void> {
  const client = await pool.connect();
  const objects = new Set<string>();
  let transactionOpen = false;

  try {
    await client.query("BEGIN");
    transactionOpen = true;

    const account = await client.query("SELECT id FROM viticket_accounts WHERE id=$1 FOR UPDATE", [owner]);
    if (!account.rowCount) fail(404, "This account is no longer available.");
    if (completion) {
      const request = await client.query(
        `SELECT id FROM viticket_account_deletion_requests
         WHERE id=$1 AND user_id=$2 AND status='pending'
         FOR UPDATE`,
        [completion.requestId, owner],
      );
      if (!request.rowCount) fail(409, "This account deletion request is no longer pending.");
    }

    const events = await client.query<OwnedEventRow>("SELECT id,data FROM viticket_events WHERE owner=$1 FOR UPDATE", [owner]);
    const applications = await client.query<OrganizerApplicationRow>("SELECT id,data FROM viticket_organizer_applications WHERE owner=$1 FOR UPDATE", [owner]);
    const stagedKyc = await client.query<{ object_path: string }>("SELECT object_path FROM viticket_organizer_uploads WHERE owner=$1", [owner]);
    const stagedFlyers = await client.query<{ object_path: string }>("SELECT object_path FROM viticket_event_flyer_uploads WHERE owner=$1", [owner]);
    const eventIds = events.rows.map((event) => event.id);
    const applicationIds = applications.rows.map((application) => application.id);
    const orders = await client.query<{ id: string }>(
      "SELECT id FROM viticket_orders WHERE owner=$1 OR event_id=ANY($2::text[]) FOR UPDATE",
      [owner, eventIds],
    );
    const orderIds = orders.rows.map((order) => order.id);
    if (orderIds.length) {
      const pendingTicketPayment = await client.query(
        "SELECT 1 FROM viticket_ticket_payments WHERE order_id=ANY($1::text[]) AND status IN ('initiating','processing') LIMIT 1",
        [orderIds],
      );
      if (pendingTicketPayment.rowCount) fail(409, "Wait for pending ticket payments to finish before deleting this account.");
    }
    const pendingOrganizerPayment = await client.query(
      "SELECT 1 FROM viticket_organizer_applications WHERE owner=$1 AND payment_reference IS NOT NULL LIMIT 1",
      [owner],
    );
    const pendingPayout = await client.query(
      "SELECT 1 FROM viticket_payout_requests WHERE organizer_id=$1 AND status='processing' LIMIT 1",
      [owner],
    );
    const unsettledTicketFunds = orderIds.length
      ? await client.query(
        `SELECT 1 FROM viticket_ticket_settlements
         WHERE order_id=ANY($1::text[])
           AND status NOT IN ('organizer_paid','refunded','legacy_settled')
         LIMIT 1`,
        [orderIds],
      )
      : { rowCount: 0 };
    if (pendingOrganizerPayment.rowCount || pendingPayout.rowCount || unsettledTicketFunds.rowCount) {
      fail(409, "Resolve organizer transfers and held ticket proceeds before deleting this account.");
    }

    for (const event of events.rows) addObjectPath(objects, event.data.image);
    for (const upload of [...stagedKyc.rows, ...stagedFlyers.rows]) addObjectPath(objects, upload.object_path);
    for (const application of applications.rows) {
      if (!application.data.encryptedKyc) continue;
      try {
        const kyc = decryptKyc<{ idFrontPath?: string; idBackPath?: string; organizerPhotoPath?: string }>(application.data.encryptedKyc);
        addObjectPath(objects, kyc.idFrontPath);
        addObjectPath(objects, kyc.idBackPath);
        addObjectPath(objects, kyc.organizerPhotoPath);
      } catch {
        logger.warn("Could not decrypt organizer documents during account deletion; database references will still be removed.");
      }
    }

    if (orderIds.length) {
      await client.query(
        `DELETE FROM viticket_ticket_refund_payouts
         WHERE settlement_id IN (SELECT id FROM viticket_ticket_settlements WHERE order_id=ANY($1::text[]))`,
        [orderIds],
      );
      await client.query("DELETE FROM viticket_ticket_settlements WHERE order_id=ANY($1::text[])", [orderIds]);
      await client.query("DELETE FROM viticket_ticket_payments WHERE order_id=ANY($1::text[])", [orderIds]);
      await client.query("DELETE FROM viticket_orders WHERE id=ANY($1::text[])", [orderIds]);
    }
    if (applicationIds.length) {
      await client.query("DELETE FROM viticket_organizer_fee_payments WHERE application_id=ANY($1::text[])", [applicationIds]);
    }
    await client.query("DELETE FROM viticket_organizer_applications WHERE owner=$1", [owner]);
    await client.query("DELETE FROM viticket_organizer_profiles WHERE owner=$1", [owner]);
    await client.query("DELETE FROM viticket_organizer_uploads WHERE owner=$1", [owner]);
    await client.query("DELETE FROM viticket_event_flyer_uploads WHERE owner=$1", [owner]);
    await client.query("DELETE FROM viticket_event_team WHERE user_id=$1 OR event_id=ANY($2::text[])", [owner, eventIds]);
    await client.query("DELETE FROM viticket_gate_assignments WHERE user_id=$1 OR event_id=ANY($2::text[])", [owner, eventIds]);
    await client.query("DELETE FROM viticket_push_subscriptions WHERE user_id=$1", [owner]);
    await client.query("DELETE FROM viticket_payout_requests WHERE organizer_id=$1", [owner]);
    await client.query("DELETE FROM viticket_offline_checkins WHERE scanner_id=$1 OR event_id=ANY($2::text[])", [owner, eventIds]);
    await client.query("DELETE FROM viticket_events WHERE owner=$1", [owner]);
    await client.query("UPDATE viticket_site_content SET updated_by='system' WHERE updated_by=$1", [owner]);
    await client.query("DELETE FROM viticket_accounts WHERE id=$1", [owner]);
    if (completion) {
      const completed = await client.query(
        `UPDATE viticket_account_deletion_requests
         SET status='completed',completed_by=$1,completed_at=NOW()
         WHERE id=$2 AND user_id=$3 AND status='pending'`,
        [completion.completedBy, completion.requestId, owner],
      );
      if (!completed.rowCount) fail(409, "This account deletion request is no longer pending.");
    }

    try {
      await deleteIdentity(owner);
    } catch {
      fail(503, "The sign-in account could not be deleted, so no Viticket records were removed.");
    }

    await client.query("COMMIT");
    transactionOpen = false;
  } catch (error) {
    if (transactionOpen) await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  const results = await Promise.allSettled([...objects].map((path) => deletePrivateObject(path)));
  const failures = results.filter((result) => result.status === "rejected").length;
  if (failures) logger.warn({ failedObjectCount: failures }, "Some private files could not be removed after account deletion.");
}
