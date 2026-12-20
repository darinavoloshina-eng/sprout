-- gardenwise.io/calendar (the ad landing page): every step, tagged with the
-- ad it came from, for the Monday report. event: view, zip, email (signed
-- up), pdf, print, ics, app (page buttons), open (email opened, once per
-- garden; ref = garden id), email-print, email-ics, email-app (email links).
CREATE TABLE calendar_events (
  at TEXT NOT NULL,
  event TEXT NOT NULL,
  src TEXT NOT NULL DEFAULT '',
  campaign TEXT NOT NULL DEFAULT '',
  ad TEXT NOT NULL DEFAULT '',
  ref TEXT
);
CREATE INDEX calendar_events_at ON calendar_events (at);
CREATE INDEX calendar_events_ref ON calendar_events (ref);
