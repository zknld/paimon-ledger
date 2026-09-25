PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS goals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  target_wishes INTEGER NOT NULL CHECK (target_wishes > 0),
  target_character_copies INTEGER NOT NULL DEFAULT 1 CHECK (target_character_copies >= 0),
  target_version TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived', 'completed')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS goal_characters (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  goal_id INTEGER NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  constellations INTEGER NOT NULL DEFAULT 0 CHECK (constellations BETWEEN 0 AND 6),
  release_version TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_goal_characters_goal ON goal_characters(goal_id);

CREATE TABLE IF NOT EXISTS daily_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  goal_id INTEGER NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
  log_date TEXT NOT NULL,
  game_version TEXT NOT NULL,
  primogems INTEGER NOT NULL CHECK (primogems >= 0),
  direct_wishes INTEGER NOT NULL CHECK (direct_wishes >= 0),
  pity INTEGER NOT NULL CHECK (pity BETWEEN 0 AND 89),
  guaranteed INTEGER NOT NULL DEFAULT 0 CHECK (guaranteed IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(goal_id, log_date)
);
CREATE INDEX IF NOT EXISTS idx_daily_logs_goal_date ON daily_logs(goal_id, log_date DESC);
CREATE INDEX IF NOT EXISTS idx_daily_logs_version ON daily_logs(game_version);

CREATE TABLE IF NOT EXISTS auth_login_attempts (
  client_key TEXT PRIMARY KEY,
  window_started_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL,
  blocked_until INTEGER NOT NULL DEFAULT 0
);

CREATE VIEW IF NOT EXISTS daily_log_metrics AS
SELECT id, goal_id, log_date, game_version, primogems, direct_wishes, pity, guaranteed,
  CAST(primogems / 160 AS INTEGER) AS primogem_wishes,
  direct_wishes + CAST(primogems / 160 AS INTEGER) AS total_wishes,
  direct_wishes + CAST(primogems / 160 AS INTEGER) + pity AS effective_capacity
FROM daily_logs;

-- Server-side projection inputs: total_wishes, pity and guaranteed.
-- Strict first 5-star cost = 90 - pity when guaranteed, otherwise 180 - pity.
-- Average projection uses a 65-wish soft-pity estimate.
