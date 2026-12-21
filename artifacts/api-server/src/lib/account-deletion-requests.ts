import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { fail } from "./ticketing";

export type AccountDeletionRequestRecord = {
  id: string;
  userId: string;
  status: string;
  requestedAt: Date;
  completedBy: string | null;
  completedAt: Date | null;
};

export async function createAccountDeletionRequest(userId: string): Promise<{ request: AccountDeletionRequestRecord; created: boolean }> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const account = await client.query("SELECT id FROM viticket_accounts WHERE id=$1 FOR UPDATE", [userId]);
    if (!account.rowCount) fail(404, "This account is no longer available.");

    const existing = await client.query<AccountDeletionRequestRecord>(
      `SELECT id,user_id AS "userId",status,requested_at AS "requestedAt",
              completed_by AS "completedBy",completed_at AS "completedAt"
       FROM viticket_account_deletion_requests
       WHERE user_id=$1 AND status='pending'
       FOR UPDATE`,
      [userId],
    );
    if (existing.rows[0]) {
      await client.query("COMMIT");
      return { request: existing.rows[0], created: false };
    }

    const inserted = await client.query<AccountDeletionRequestRecord>(
      `INSERT INTO viticket_account_deletion_requests(id,user_id,status)
       VALUES($1,$2,'pending')
       RETURNING id,user_id AS "userId",status,requested_at AS "requestedAt",
                 completed_by AS "completedBy",completed_at AS "completedAt"`,
      [randomUUID(), userId],
    );
    await client.query("COMMIT");
    return { request: inserted.rows[0]!, created: true };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function getAccountDeletionRequest(userId: string): Promise<AccountDeletionRequestRecord | null> {
  const result = await pool.query<AccountDeletionRequestRecord>(
    `SELECT id,user_id AS "userId",status,requested_at AS "requestedAt",
            completed_by AS "completedBy",completed_at AS "completedAt"
     FROM viticket_account_deletion_requests
     WHERE user_id=$1
     ORDER BY requested_at DESC
     LIMIT 1`,
    [userId],
  );
  return result.rows[0] ?? null;
}

export async function listAccountDeletionRequests(): Promise<AccountDeletionRequestRecord[]> {
  const result = await pool.query<AccountDeletionRequestRecord>(
    `SELECT id,user_id AS "userId",status,requested_at AS "requestedAt",
            completed_by AS "completedBy",completed_at AS "completedAt"
     FROM viticket_account_deletion_requests
     ORDER BY requested_at DESC
     LIMIT 100`,
  );
  return result.rows;
}

export async function getAccountDeletionRequestById(id: string): Promise<AccountDeletionRequestRecord | null> {
  const result = await pool.query<AccountDeletionRequestRecord>(
    `SELECT id,user_id AS "userId",status,requested_at AS "requestedAt",
            completed_by AS "completedBy",completed_at AS "completedAt"
     FROM viticket_account_deletion_requests
     WHERE id=$1`,
    [id],
  );
  return result.rows[0] ?? null;
}
