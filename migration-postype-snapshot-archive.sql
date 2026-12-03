-- Additive, repeatable. Run on the existing shared PIA D1 before deploying the new code.
-- One row per post per successful capture. The same snapshot_id groups a capture.
CREATE TABLE IF NOT EXISTS postype_snapshot_archive (
  channel TEXT NOT NULL CHECK(channel IN ('sophia','junjinfan')),
  snapshot_id TEXT NOT NULL,
  day TEXT NOT NULL, captured_at TEXT NOT NULL, source TEXT NOT NULL,
  complete INTEGER NOT NULL CHECK(complete IN (0,1)), note TEXT NOT NULL DEFAULT '',
  post_id TEXT NOT NULL, title TEXT NOT NULL, url TEXT NOT NULL,
  series TEXT NOT NULL DEFAULT '', views INTEGER NOT NULL CHECK(views>=0),
  approximate INTEGER NOT NULL CHECK(approximate IN (0,1)),
  PRIMARY KEY(channel,snapshot_id,post_id)
);
CREATE INDEX IF NOT EXISTS idx_postype_snapshot_archive_day ON postype_snapshot_archive(channel,day,captured_at);

-- Preserve the existing daily snapshots for @sophia.
INSERT OR IGNORE INTO postype_snapshot_archive(channel,snapshot_id,day,captured_at,source,complete,note,post_id,title,url,series,views,approximate)
SELECT 'sophia','legacy:'||d.day||':'||d.captured_at,d.day,d.captured_at,d.source,d.complete,d.note,o.post_id,o.title,o.url,o.series,o.views,o.approximate
FROM postype_days d JOIN postype_observations o ON o.day=d.day
WHERE NOT EXISTS (SELECT 1 FROM postype_snapshot_archive a WHERE a.channel='sophia' AND a.day=d.day AND a.captured_at=d.captured_at);

-- Preserve the existing daily snapshots for @junjinfan.
INSERT OR IGNORE INTO postype_snapshot_archive(channel,snapshot_id,day,captured_at,source,complete,note,post_id,title,url,series,views,approximate)
SELECT 'junjinfan','legacy:'||d.day||':'||d.captured_at,d.day,d.captured_at,d.source,d.complete,d.note,o.post_id,o.title,o.url,o.series,o.views,o.approximate
FROM postype_test_days d JOIN postype_test_observations o ON o.day=d.day
WHERE NOT EXISTS (SELECT 1 FROM postype_snapshot_archive a WHERE a.channel='junjinfan' AND a.day=d.day AND a.captured_at=d.captured_at);
