import { pool } from "@workspace/db";

export type OrganizerProfileInput = {
  displayName: string;
  description: string;
  website: string | null;
};

type OrganizerProfileRow = {
  displayName: string;
  description: string;
  website: string | null;
  updatedAt: Date;
};

function toProfile(row: OrganizerProfileRow) {
  return {
    displayName: row.displayName,
    description: row.description,
    website: row.website,
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

export async function getOrganizerProfile(owner: string) {
  const result = await pool.query<OrganizerProfileRow>(
    `SELECT display_name AS "displayName",description,website,updated_at AS "updatedAt"
     FROM viticket_organizer_profiles WHERE owner=$1`,
    [owner],
  );
  return result.rows[0] ? toProfile(result.rows[0]) : null;
}

export async function saveOrganizerProfile(owner: string, profile: OrganizerProfileInput) {
  const result = await pool.query<OrganizerProfileRow>(
    `INSERT INTO viticket_organizer_profiles(owner,display_name,description,website)
     VALUES($1,$2,$3,$4)
     ON CONFLICT(owner) DO UPDATE SET
       display_name=EXCLUDED.display_name,
       description=EXCLUDED.description,
       website=EXCLUDED.website,
       updated_at=NOW()
     RETURNING display_name AS "displayName",description,website,updated_at AS "updatedAt"`,
    [owner, profile.displayName, profile.description, profile.website],
  );
  return toProfile(result.rows[0]);
}
