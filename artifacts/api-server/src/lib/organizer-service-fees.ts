import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { fail, serviceFeePercentToBasisPoints } from "./ticketing";

export async function updateOrganizerServiceFee(userId: string, serviceFeePercent: number, adjustedBy: string) {
  const newBasisPoints = serviceFeePercentToBasisPoints(serviceFeePercent);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query<{ role: string; serviceFeeBasisPoints: number }>(
      `SELECT role,service_fee_basis_points AS "serviceFeeBasisPoints"
       FROM viticket_accounts WHERE id=$1 FOR UPDATE`,
      [userId],
    );
    const organizer = result.rows[0];
    if (!organizer) fail(404, "Organizer account not found.");
    if (organizer.role !== "organizer") fail(409, "Only approved organizer accounts can have a custom ticket fee.");
    const previousBasisPoints = Number(organizer.serviceFeeBasisPoints);
    if (previousBasisPoints === newBasisPoints) fail(409, "That organizer already has this service-fee rate.");
    const updated = await client.query<{ serviceFeeBasisPoints: number }>(
      `UPDATE viticket_accounts SET service_fee_basis_points=$1 WHERE id=$2
       RETURNING service_fee_basis_points AS "serviceFeeBasisPoints"`,
      [newBasisPoints, userId],
    );
    const adjustedAt = new Date();
    await client.query(
      `INSERT INTO viticket_organizer_service_fee_adjustments
       (id,user_id,previous_basis_points,new_basis_points,adjusted_by,created_at)
       VALUES($1,$2,$3,$4,$5,$6)`,
      [randomUUID(), userId, previousBasisPoints, newBasisPoints, adjustedBy, adjustedAt],
    );
    await client.query("COMMIT");
    return {
      userId,
      previousPercent: previousBasisPoints / 100,
      serviceFeePercent: Number(updated.rows[0].serviceFeeBasisPoints) / 100,
      adjustedBy,
      adjustedAt,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
