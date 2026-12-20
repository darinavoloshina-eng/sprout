-- The Wednesday Facebook-groups email: one row per Wednesday it went out,
-- with the posts Claude wrote, so later weeks don't repeat them.
CREATE TABLE fb_posts (
  week TEXT PRIMARY KEY,    -- the Wednesday, YYYY-MM-DD (California)
  sent_at TEXT NOT NULL,
  posts_json TEXT NOT NULL  -- [{kind, groups, label, body}], [] if writing failed
);
