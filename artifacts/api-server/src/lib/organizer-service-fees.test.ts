import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { updateOrganizerServiceFee } from "./organizer-service-fees";

const prefix = `service_fee_test_${randomUUID()}`;
const organizer = `${prefix}_organizer`;
const buyer = `${prefix}_buyer`;
const admin = `${prefix}_admin`;

try {
  await pool.query("INSERT INTO viticket_accounts(id,role) VALUES($1,'organizer'),($2,'buyer')", [organizer, buyer]);
  const reduced = await updateOrganizerServiceFee(organizer, 2.5, admin);
  assert.equal(reduced.previousPercent, 6);
  assert.equal(reduced.serviceFeePercent, 2.5);

  const waived = await updateOrganizerServiceFee(organizer, 0, admin);
  assert.equal(waived.previousPercent, 2.5);
  assert.equal(waived.serviceFeePercent, 0);

  const history = await pool.query<{
    previous_basis_points: number; new_basis_points: number; adjusted_by: string;
  }>(
    `SELECT previous_basis_points,new_basis_points,adjusted_by
     FROM viticket_organizer_service_fee_adjustments WHERE user_id=$1 ORDER BY created_at ASC`,
    [organizer],
  );
  assert.deepEqual(history.rows.map((item) => [item.previous_basis_points, item.new_basis_points, item.adjusted_by]), [
    [600, 250, admin],
    [250, 0, admin],
  ], "Every organizer fee change records its old rate, new rate, and admin.");

  await assert.rejects(updateOrganizerServiceFee(buyer, 1, admin), (error: unknown) => (error as { status?: number }).status === 409);
  for (const invalidRate of [-0.01, 6.01, 1.001]) {
    await assert.rejects(updateOrganizerServiceFee(organizer, invalidRate, admin), (error: unknown) => (error as { status?: number }).status === 400);
  }
  await assert.rejects(updateOrganizerServiceFee(organizer, 0, admin), (error: unknown) => (error as { status?: number }).status === 409);

  const unchanged = await pool.query<{ service_fee_basis_points: number }>(
    "SELECT service_fee_basis_points FROM viticket_accounts WHERE id=$1",
    [organizer],
  );
  assert.equal(unchanged.rows[0]?.service_fee_basis_points, 0, "Rejected changes leave the current rate untouched.");
  process.stdout.write("PASS: organizer service fees can be adjusted, waived, audited, and rejected for invalid or ineligible accounts.\n");
} finally {
  await pool.query("DELETE FROM viticket_organizer_service_fee_adjustments WHERE user_id=$1", [organizer]);
  await pool.query("DELETE FROM viticket_accounts WHERE id=ANY($1::text[])", [[organizer, buyer]]);
  await pool.end();
}
