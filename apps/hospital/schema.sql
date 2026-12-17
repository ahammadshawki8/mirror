-- One database per hospital. Nothing here ever leaves this hospital's origin.
-- scope is "live" for the coordinator's pool or "sb:<id>" for a visitor's demo sandbox.

CREATE TABLE IF NOT EXISTS pairs (
  scope TEXT NOT NULL,
  token TEXT NOT NULL,              -- opaque id, the only thing other sites ever see
  created_at TEXT NOT NULL,
  status TEXT NOT NULL,             -- waiting | proposed | confirmed | withdrawn
  recipient_name TEXT NOT NULL,     -- private: never sent to a model or another site
  donor_name TEXT NOT NULL,         -- private
  relation TEXT NOT NULL,           -- private
  recipient_json TEXT NOT NULL,     -- blood group, typing, antigens, unacceptable antigens
  donor_json TEXT NOT NULL,         -- blood group, typing, antigens, age, arteries, eGFR, BMI
  PRIMARY KEY (scope, token)
);

CREATE TABLE IF NOT EXISTS scopes (
  scope TEXT PRIMARY KEY,
  version INTEGER NOT NULL DEFAULT 0,  -- bumps on every change, for expectedVersion checks
  seeded_at TEXT,
  last_seen TEXT NOT NULL
);

-- What this hospital sent where: the privacy panel reads it.
CREATE TABLE IF NOT EXISTS disclosures (
  scope TEXT NOT NULL,
  at TEXT NOT NULL,
  destination TEXT NOT NULL,
  fields TEXT NOT NULL,
  note TEXT
);

CREATE INDEX IF NOT EXISTS pairs_scope ON pairs (scope, created_at);
CREATE INDEX IF NOT EXISTS disclosures_scope ON disclosures (scope, at);

-- This hospital's answers on loops the Exchange proposed. key makes a resend harmless.
CREATE TABLE IF NOT EXISTS votes (
  proposal TEXT PRIMARY KEY,
  vote TEXT NOT NULL,               -- yes | no, final
  key TEXT NOT NULL,                -- idempotency key sent with the vote
  state TEXT NOT NULL,              -- sending | recorded | refused | unknown
  at TEXT NOT NULL
);

-- Private status links for families: the code is all the link carries.
CREATE TABLE IF NOT EXISTS family_links (
  code TEXT PRIMARY KEY,
  scope TEXT NOT NULL,
  token TEXT NOT NULL
);
