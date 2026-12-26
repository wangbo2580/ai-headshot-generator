-- AI Headshot Generator — initial schema.
-- Preview and production each get their own database (QA data isolation);
-- apply with:
--   npx wrangler d1 migrations apply DB --env preview --remote
--   npx wrangler d1 migrations apply DB --env production --remote
--
-- The sign-in kit (lib/shipsite-auth.mjs) and the relay kit
-- (lib/shipsite-relay.mjs) create their own tables (shupsite sessions,
-- identities, auth attempts, shipsite_relay_events) with IF NOT EXISTS the
-- first time they run; they are intentionally not listed here.

-- Cloud lane metering, from the backend contract (cloud_credits): one row
-- per signed-in account, written only by the verified payment webhook and
-- decremented only by POST /api/headshots/cloud.
CREATE TABLE IF NOT EXISTS cloud_credits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  credits_remaining INTEGER NOT NULL DEFAULT 0,
  credits_purchased INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_cloud_credits_user ON cloud_credits(user_id);

-- One row per paid cloud batch. Holds the candidate URLs and the request's
-- Idempotency-Key so a replayed key returns the same batch without a second
-- decrement, and carries expires_at for the contract's 7-day retention
-- window (photo bytes themselves are never stored; candidates are URLs
-- Replicate serves).
CREATE TABLE IF NOT EXISTS cloud_batches (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  idempotency_key TEXT,
  status TEXT NOT NULL DEFAULT 'processing',
  candidates TEXT NOT NULL DEFAULT '[]',
  replicate_id TEXT,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cloud_batches_user_key ON cloud_batches(user_id, idempotency_key);

-- Contact form messages (platform-fixed path POST /api/_site/contact and
-- the form's own POST /api/contact, which shares the handler).
CREATE TABLE IF NOT EXISTS shipsite_contact_messages (
  id TEXT PRIMARY KEY,
  path TEXT,
  payload TEXT,
  created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_contact_created ON shipsite_contact_messages(created_at);

-- Client analytics events (the kit's POST /api/_site/events ingestion).
CREATE TABLE IF NOT EXISTS shipsite_events (
  id TEXT PRIMARY KEY,
  name TEXT,
  path TEXT,
  props TEXT,
  occurred_at TEXT,
  sid TEXT
);
CREATE INDEX IF NOT EXISTS idx_events_occurred ON shipsite_events(occurred_at);

-- Public reviews: POST /api/_site/reviews writes, GET /api/conversion-proof
-- serves only rows marked public with status 'shown'. Rows stay hidden
-- until a visitor both ticks "publish" and writes a comment.
CREATE TABLE IF NOT EXISTS shipsite_reviews (
  id TEXT PRIMARY KEY,
  rating INTEGER,
  comment TEXT,
  public INTEGER,
  path TEXT,
  version TEXT,
  status TEXT,
  created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_reviews_public ON shipsite_reviews(public, status, created_at);
