import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { assignOrganizerAccess } from "./admin-organizers";

const prefix = `admin_organizer_test_${randomUUID()}`;
const admin = `${prefix}_admin`;
const direct = `${prefix}_direct`;
const applicant = `${prefix}_applicant`;
const waiting = `${prefix}_waiting`;
const applicationId = randomUUID();
const paymentId = randomUUID();
const reference = `fee_${randomUUID()}`;

try {
  await pool.query(
    "INSERT INTO viticket_accounts(id,role) VALUES($1,'buyer'),($2,'buyer'),($3,'buyer')",
    [direct, applicant, waiting],
  );

  const directAssignment = await assignOrganizerAccess(direct, admin);
  assert.deepEqual(directAssignment, { userId: direct, role: "organizer", alreadyOrganizer: false });
  const directAccount = await pool.query<{ role: string; service_fee_basis_points: number }>(
    "SELECT role,service_fee_basis_points FROM viticket_accounts WHERE id=$1",
    [direct],
  );
  assert.equal(directAccount.rows[0]?.role, "organizer");
  assert.equal(directAccount.rows[0]?.service_fee_basis_points, 600, "Direct organizer activation keeps the standard 6% fee.");
  assert.deepEqual(await assignOrganizerAccess(direct, admin), {
    userId: direct,
    role: "organizer",
    alreadyOrganizer: true,
  });

  await pool.query(
    `INSERT INTO viticket_organizer_applications(id,owner,status,fee_status,fee_amount,data)
     VALUES($1,$2,'pending_payment','pending',50000,'{}'::jsonb)`,
    [applicationId, applicant],
  );
  await assignOrganizerAccess(applicant, admin);
  const application = await pool.query<{
    status: string; fee_status: string; fee_amount: number; admin_note: string;
  }>(
    `SELECT status,fee_status,fee_amount,admin_note
     FROM viticket_organizer_applications WHERE id=$1`,
    [applicationId],
  );
  assert.deepEqual(
    [application.rows[0]?.status, application.rows[0]?.fee_status, Number(application.rows[0]?.fee_amount)],
    ["approved", "waived", 0],
    "Direct organizer assignment bypasses review and waives an unpaid activation fee.",
  );
  assert.match(application.rows[0]?.admin_note ?? "", /assigned directly by admin/);
  const adjustment = await pool.query<{ new_amount: number; adjusted_by: string }>(
    "SELECT new_amount,adjusted_by FROM viticket_organizer_fee_adjustments WHERE application_id=$1",
    [applicationId],
  );
  assert.equal(Number(adjustment.rows[0]?.new_amount), 0);
  assert.equal(adjustment.rows[0]?.adjusted_by, admin);

  await pool.query(
    `INSERT INTO viticket_organizer_applications(id,owner,status,fee_status,fee_amount,payment_reference,data)
     VALUES($1,$2,'pending_payment','pending',50000,$3,'{}'::jsonb)`,
    [randomUUID(), waiting, reference],
  );
  const pendingApp = await pool.query<{ id: string }>(
    "SELECT id FROM viticket_organizer_applications WHERE owner=$1",
    [waiting],
  );
  await pool.query(
    `INSERT INTO viticket_organizer_fee_payments(id,application_id,reference,status,amount)
     VALUES($1,$2,$3,'processing',50000)`,
    [paymentId, pendingApp.rows[0]!.id, reference],
  );
  await assert.rejects(
    assignOrganizerAccess(waiting, admin),
    (error: unknown) => (error as { status?: number }).status === 409,
  );
  const unchanged = await pool.query<{ role: string; status: string; fee_amount: number }>(
    `SELECT a.role,o.status,o.fee_amount
     FROM viticket_accounts a
     JOIN viticket_organizer_applications o ON o.owner=a.id
     WHERE a.id=$1`,
    [waiting],
  );
  assert.deepEqual(
    [unchanged.rows[0]?.role, unchanged.rows[0]?.status, Number(unchanged.rows[0]?.fee_amount)],
    ["buyer", "pending_payment", 50000],
    "An in-flight fee payment prevents partial organizer activation.",
  );
  process.stdout.write("PASS: admins can activate existing users as organizers, waive pending fees, and safely reject in-flight payments.\n");
} finally {
  await pool.query("DELETE FROM viticket_organizer_fee_payments WHERE id=$1", [paymentId]);
  await pool.query("DELETE FROM viticket_organizer_fee_adjustments WHERE application_id=$1", [applicationId]);
  await pool.query("DELETE FROM viticket_organizer_applications WHERE owner=ANY($1::text[])", [[applicant, waiting]]);
  await pool.query("DELETE FROM viticket_accounts WHERE id=ANY($1::text[])", [[direct, applicant, waiting]]);
  await pool.end();
}
