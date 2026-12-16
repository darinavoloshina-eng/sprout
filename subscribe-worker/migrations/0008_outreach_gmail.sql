-- Pitches sent through the founder's Gmail: the thread, so follow-ups go
-- in the same conversation and replies can be spotted.
ALTER TABLE outreach ADD COLUMN gmail_thread_id TEXT;
ALTER TABLE outreach ADD COLUMN gmail_message_id TEXT;
