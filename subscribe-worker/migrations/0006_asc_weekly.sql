-- App Store weekly numbers, saved once per Apple report instance so the
-- Monday report only fetches the newest week (Workers cap outside calls).
CREATE TABLE IF NOT EXISTS asc_weekly (
  report TEXT NOT NULL,           -- 'downloads' or 'engagement'
  processing_date TEXT NOT NULL,  -- Apple's date for that weekly instance
  agg_json TEXT NOT NULL,
  PRIMARY KEY (report, processing_date)
);
