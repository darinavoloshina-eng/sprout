-- Ready-made items for a given Monday report (e.g. Reddit posts and mod
-- messages written ahead of time). Shown in a "Ready to post" section and
-- given to the planner so the week's tasks include them.
CREATE TABLE report_notes (
  week TEXT NOT NULL,       -- the Monday, YYYY-MM-DD (California)
  sort INTEGER NOT NULL,
  title TEXT NOT NULL,      -- e.g. "r/TexasGardening: message the mods"
  hint TEXT,                -- one short line under the title
  body TEXT NOT NULL,       -- the text to copy
  PRIMARY KEY (week, sort)
);
