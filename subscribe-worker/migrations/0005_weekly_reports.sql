-- The Monday acquisition report: one row per week it went out, so the cron
-- sends it once and next week's to-do list can see last week's numbers.
CREATE TABLE IF NOT EXISTS weekly_reports (
  week TEXT PRIMARY KEY,          -- the Monday's date, America/Los_Angeles
  sent_at TEXT NOT NULL,
  metrics_json TEXT NOT NULL,
  todo_json TEXT NOT NULL
);
