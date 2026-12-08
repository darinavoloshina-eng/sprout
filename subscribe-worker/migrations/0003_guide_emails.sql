-- The seed starting and soil building emails go out once a season each.
-- These hold the date each was last sent for (the first sowing date, and
-- that spring's last frost date), so the hourly cron never repeats one.
ALTER TABLE gardens ADD COLUMN seed_email_for TEXT;
ALTER TABLE gardens ADD COLUMN soil_email_for TEXT;
