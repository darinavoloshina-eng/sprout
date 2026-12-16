-- The press and blogger outreach list. The weekly outreach agent
-- (src/outreach.ts) finds each target's contact and drafts the pitch; the
-- founder sends it from her own inbox and marks it sent from the email.
CREATE TABLE outreach (
  id TEXT PRIMARY KEY,
  priority INTEGER NOT NULL DEFAULT 2,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  why TEXT,
  pitch TEXT,            -- which template: blogger, editor, local, roundup, podcast
  link TEXT,
  contact_hint TEXT,
  added_by TEXT NOT NULL DEFAULT 'list',  -- 'list' (the founder's) or 'agent' (found by search)
  -- todo -> drafted -> sent -> replied; or skipped / nocontact
  status TEXT NOT NULL DEFAULT 'todo',
  contact_name TEXT,
  contact_email TEXT,
  contact_url TEXT,      -- a contact form or page, when there's no public email
  contact_source TEXT,   -- where the email was found, so it can be checked
  subject TEXT,
  body TEXT,
  followup_body TEXT,
  token TEXT UNIQUE,     -- for the "I sent it" / "Skip" links
  created_at TEXT NOT NULL,
  drafted_at TEXT,
  sent_at TEXT,
  followup_drafted_at TEXT,
  followed_up_at TEXT,
  replied_at TEXT
);

CREATE TABLE outreach_runs (
  week TEXT PRIMARY KEY,
  sent_at TEXT NOT NULL
);
