# Harvest to kitchen: plan

Status: planned 2026-11-15, not built. Target: ship in 1.1.4 or 1.2 (December/January).

## Why
- Beginners need to feel successful to come back next season. Seeing "$84 of food" and
  knowing what to do with a pile of zucchini is that feeling.
- "Seed to plate" is the GardenWise promise, and food is Darina's background. The storage and
  cooking notes are written in her voice, which competitors can't copy.
- The share card is free marketing: "I've grown $84 of food in my backyard" with GardenWise on it.
- No AI and no server: everything is on the phone, so there are no running costs and no privacy
  changes.

## What people see

### 1. Logging a pick (Add harvest, already exists)
- Keep weight, and add **count** as the easier option: "4 cucumbers", "a handful of basil".
  Most beginners don't own a kitchen scale, so weight-only logging is the biggest reason people
  won't log at all.
  - Count is converted to an estimated weight using an average weight per item for each crop
    (a cucumber is about 0.6 lb, a tomato about 0.4 lb, a handful of herbs about 1 oz).
  - Leafy greens and herbs offer "a handful / a bowl / a big bowl" instead of a number.

### 2. After saving: the "Nice pick!" screen (new)
Shown right after a pick is saved, instead of going straight back:
- **This pick:** "4 cucumbers · about $3.80 at the store"
- **Season total:** "You've grown $84 of food this season" (with lbs underneath)
- **How to store it:** where (counter, fridge, cool and dark), how long it keeps, one tip.
  Example, tomatoes: "Counter, stem side down, out of the sun. Ripe ones keep 2 to 3 days. Never
  the fridge unless they're cut: it makes them mealy."
- **What to cook:** three short ideas, each one or two lines:
  1. Something raw or 5 minutes (cucumber: smashed cucumber salad with salt, vinegar, sesame)
  2. Something cooked
  3. "Too many?": a way to preserve or give away (quick fridge pickles)
- **Share** button, then **Done**.

### 3. Season total in more places
- Log screen header: "$84 of food this season · 23 lbs".
- Season Recap card (already shareable): add the dollar total as the headline number.
- Plant page: "Tomatoes so far: 9 lbs, about $27".

### 4. Share card
- Reuse the Season Recap's existing picture-sharing (react-native-view-shot), sized for
  Instagram stories (1080 × 1920) and feed posts.
- Shows: the dollar total, lbs, top 3 crops with their icons, "Grown with GardenWise", gardenwise.io.
- The share message includes the App Store link with an `ct=share` campaign tag once the provider
  token is set up.

## Prices
- One table in the app: estimated price per pound for each crop (per bunch for herbs).
- Source: average US grocery prices (USDA Economic Research Service "Fruit and Vegetable Prices",
  latest year), with typical store prices filling in crops it doesn't cover (herbs, tomatillos,
  kohlrabi). Refresh once a year.
- Always labeled as an estimate: "about $3.80 at the store". A small "How we estimate" note says
  it's based on average US grocery prices.
- Metric users see their own units for weight; currency stays dollars in v1 (most users are US).

## Content (the brand part)
- About 70 edible crops × (storage + 3 cook ideas). Flowers get storage only ("cut in the
  morning, recut stems, fresh water"), or are skipped.
- I draft all of it; Darina edits it in her voice. Short, practical, no em dashes.
- Lives in one file (`src/content/kitchen.ts`) so it's easy to edit and review.

## Kitchen reminders (phase 2, right after v1)
Built on the reminders the app already schedules on the phone (nudgeEngine.ts and
notifications.ts) and the harvest timing it already estimates (harvestWindowsFor), so no server
and no push setup are needed.

1. **"Almost ready"**: a few days before a planted crop's harvest window opens.
   "Your zucchini should be ready this week. First one? Grill it with olive oil and lemon."
   Tapping opens that crop's kitchen card (store + cook).
2. **"Too many?"**: two or three days after a big pick, or the second pick of the same crop in a
   week. "Still have cucumbers? Quick fridge pickles take 10 minutes."
3. **Not right after a pick**: the "Nice pick!" screen already covers that moment.

Guardrails:
- At most one kitchen reminder a week, sent Thursday or Saturday morning (when people plan meals
  and shop).
- Only for crops the person has marked planted or picked.
- Its own switch in Settings ("Harvest and recipe ideas"), on by default for people who allowed
  notifications, so it's easy to turn off without losing watering reminders.
- Apple only allows marketing notifications with opt-in. These are about the person's own crops,
  so they count as app content, but the separate switch keeps them clearly optional.

Later, when the weekly email is switched on: a "From your garden to your kitchen" section with the
same idea plus one longer recipe. The email is also where a seasonal recipe from Darina could go.

## Free vs Pro
- All free. This is the feel-good, word-of-mouth feature; it brings people in and back.
- Pro can later get a "season report" (best crops, value per crop, compared with last year).

## Not in v1
- Full recipes with ingredient lists and steps (link-outs or a recipe library later).
- Preserving guides (canning, freezing charts).
- Meal planning or "use it up" reminders.

## Decisions for Darina
1. **Prices: regular or organic?** Garden food is closer to organic, and organic prices make the
   total about 30 to 50% higher. Regular prices are more defensible. Recommendation: regular
   prices, and say "at the store".
2. **Count-based logging:** add it (recommended), or keep weight only?
3. **Content voice:** I write first drafts for all crops and you edit, or you write a few
   favorites first so I can match your voice?
4. **Season:** calendar year (resets January 1), or "since your first pick this year"? Recommendation:
   calendar year, matching the Season Recap.

## Build order
1. Price table + average weight per item + season total math (with tests).
2. Count option on Add harvest.
3. "Nice pick!" screen.
4. Totals on Log, Plant page and Season Recap.
5. Content drafts for all crops, then Darina's edit.
6. Share card.

Rough size: 2 to 3 sessions for the app work; the writing and editing pass is the longest part.

## Decisions (2026-11-15)
- Regular grocery prices; count-based logging yes; season resets January 1.
- Voice: the app's existing calm grower voice (short instructions, a sensory cue, one short why).
  Notifications are the exception: playful hooks that tease the recipe and give a reason to tap
  ("Zucchini are sneaking up on you" / "A few are almost ready. Char the first one with mint, chili
  and lemon."). No cooking time in notifications.
- Money wording: "You grew $84 of food" with "what it would cost to buy at the store". Never
  "saved" (seeds cost money) and nothing that sounds like resale value.
- One star recipe per crop to start. No second quick idea; "Too many?" tips later.
- Real photos from Darina for every star recipe. Emoji icons stay for now.
- Mockups: https://claude.ai/artifact/4cTh7BqpYSe2iXGCnvee9k

## Home recipe card (2026-11-18, from the D reskin mocks)
- A "Cook from your garden" card on Home that shows a different star recipe each day.
- Pool, in order of preference: crops ready to pick now, then crops they've picked this season,
  then crops in their garden, then any recipe that's in season for their region.
- Changes once a day (stable for the day, so it doesn't jump around while they're using the app).
  Skips yesterday's recipe so it always feels new.
- Free for everyone (recipes are a reason to open the app, not a paywall).
