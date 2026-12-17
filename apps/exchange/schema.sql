-- MIRROR Exchange. No medical data: pair tokens, signed blinded sets, signed edges,
-- each round's arbiter input and result, and the proposals with their votes.

CREATE TABLE IF NOT EXISTS rounds (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  status TEXT NOT NULL,          -- running | solved
  data_json TEXT NOT NULL        -- plan, steps done, input, results, pre-screens
);

-- Each hospital's signed answer for one step of one round, exactly as received.
CREATE TABLE IF NOT EXISTS round_steps (
  round_id TEXT NOT NULL,
  step TEXT NOT NULL,
  body_json TEXT NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (round_id, step)
);

CREATE TABLE IF NOT EXISTS proposals (
  id TEXT PRIMARY KEY,
  round_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  status TEXT NOT NULL,          -- open | committed | released
  data_json TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS rounds_created ON rounds (created_at);
CREATE INDEX IF NOT EXISTS proposals_created ON proposals (created_at);
