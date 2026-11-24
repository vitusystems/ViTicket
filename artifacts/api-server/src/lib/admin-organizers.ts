import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { fail } from "./ticketing";

export async function assignOrganizerAccess(userId: string, assignedBy: string) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const applicationResult = await client.query<{
      id: string;
      status: string;
      feeStatus: string;
      feeAmount: number;
    }>(
      `SELECT id,status,fee_status AS "feeStatus",fee_amount AS "feeAmount"
       FROM viticket_organizer_applications
       WHERE owner=$1
       FOR UPDATE`,
      [userId],
    );
    const application = applicationResult.rows[0];

    if (application) {
      const activePayment = await client.query(
        `SELECT 1 FROM viticket_organizer_fee_payments
         WHERE application_id=$1 AND status IN ('pending','processing')
         LIMIT 1`,
        [application.id],
      );
      if (activePayment.rowCount) {
        fail(409, "This account has an activation-fee payment in progress. Wait for it to finish before assigning organizer access.");
      }
    }

    const accountResult = await client.query<{ role: string }>(
      "SELECT role FROM viticket_accounts WHERE id=$1 FOR UPDATE",
      [userId],
    );
    const alreadyOrganizer = accountResult.rows[0]?.role === "organizer";
    await client.query(
      `INSERT INTO viticket_accounts(id,role) VALUES($1,'organizer')
       ON CONFLICT(id) DO UPDATE SET role='organizer'`,
      [userId],
    );

    if (application) {
      const paid = application.feeStatus === "paid";
      if (!paid && application.feeStatus === "pending" && Number(application.feeAmount) > 0) {
        await client.query(
          `INSERT INTO viticket_organizer_fee_adjustments
           (id,application_id,previous_amount,new_amount,adjusted_by)
           VALUES($1,$2,$3,0,$4)`,
          [randomUUID(), application.id, Number(application.feeAmount), assignedBy],
        );
      }
      await client.query(
        `UPDATE viticket_organizer_applications
         SET status='approved',
             fee_status=CASE WHEN fee_status='paid' THEN 'paid' ELSE 'waived' END,
             fee_amount=CASE WHEN fee_status='paid' THEN fee_amount ELSE 0 END,
             payment_reference=NULL,
             payment_transaction_id=CASE WHEN fee_status='paid' THEN payment_transaction_id ELSE NULL END,
             admin_note=LEFT(
               CONCAT_WS(E'\\n',NULLIF(admin_note,''),'Organizer access assigned directly by admin ' || $1),
               1000
             ),
             updated_at=NOW()
         WHERE id=$2`,
        [assignedBy, application.id],
      );
    }

    await client.query("COMMIT");
    return { userId, role: "organizer" as const, alreadyOrganizer };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
