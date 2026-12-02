-- Additive migration; safe to run again. Existing tables are untouched.
CREATE TABLE IF NOT EXISTS postype_test_days (
  day TEXT PRIMARY KEY, captured_at TEXT NOT NULL, source TEXT NOT NULL,
  complete INTEGER NOT NULL CHECK(complete IN (0,1)), note TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS postype_test_observations (
  day TEXT NOT NULL REFERENCES postype_test_days(day), post_id TEXT NOT NULL,
  title TEXT NOT NULL, url TEXT NOT NULL, series TEXT NOT NULL DEFAULT '',
  views INTEGER NOT NULL CHECK(views>=0), approximate INTEGER NOT NULL CHECK(approximate IN (0,1)),
  PRIMARY KEY(day,post_id)
);
CREATE TABLE IF NOT EXISTS postype_test_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, status TEXT NOT NULL, message TEXT NOT NULL
);
