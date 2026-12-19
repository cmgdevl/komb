import { Pool } from "pg";

// One shared Postgres pool, used when DATABASE_URL is set (Railway Postgres in production).
// Without it, the radar falls back to Upstash or a local file and lookups are not stored.

const SCHEMA = `
CREATE TABLE IF NOT EXISTS radar_sightings (
  radar_key   text        NOT NULL,
  device_hash text        NOT NULL,
  lga         text        NOT NULL,
  ward        text,
  batch       text        NOT NULL,
  product     text        NOT NULL,
  seen_at     timestamptz NOT NULL,
  PRIMARY KEY (radar_key, device_hash)
);
CREATE INDEX IF NOT EXISTS radar_sightings_seen_at ON radar_sightings (seen_at);

CREATE TABLE IF NOT EXISTS scan_lookups (
  id               bigserial   PRIMARY KEY,
  scan_id          text        NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  mode             text        NOT NULL,
  lga              text        NOT NULL,
  ward             text,
  product          text,
  reg_no           text,
  batch            text,
  manufacturer     text,
  verdict          text        NOT NULL,
  reasons          text[]      NOT NULL DEFAULT '{}',
  radar_counted    boolean     NOT NULL DEFAULT false,
  vision_cache_hit boolean     NOT NULL DEFAULT false,
  device_hash      text        NOT NULL
);
CREATE INDEX IF NOT EXISTS scan_lookups_created_at ON scan_lookups (created_at);
`;

let pool: Pool | null = null;
let schemaReady: Promise<void> | null = null;

export function hasDatabase(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

function getPool(): Pool {
  if (!pool) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL?.trim(),
      max: 5,
      connectionTimeoutMillis: 4000,
      idleTimeoutMillis: 30_000,
    });
    pool.on("error", (err) => console.error("[db] idle client error", err));
  }
  return pool;
}

export async function db(): Promise<Pool> {
  const p = getPool();
  if (!schemaReady) {
    schemaReady = p
      .query(SCHEMA)
      .then(() => undefined)
      .catch((err) => {
        schemaReady = null;
        throw err;
      });
  }
  await schemaReady;
  return p;
}

export async function closeDatabase(): Promise<void> {
  if (pool) {
    const p = pool;
    pool = null;
    schemaReady = null;
    await p.end();
  }
}
