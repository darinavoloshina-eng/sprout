# GardenWise App Store listing (version 1.1.4)

Paste into App Store Connect when you submit 1.1.4. Character counts are checked against Apple's limits.

How search works: Apple only searches the **name**, **subtitle** and **keywords** fields, and it
combines words across all three. A word never needs to appear twice. The description and
promotional text are not searched. In the US store, Apple also searches the **Spanish (Mexico)**
listing, which gives us a second 100-character keyword field.

## App Information (English, U.S.), unchanged

- **Name** (30/30): GardenWise: Grow Your Own Food
- **Subtitle** (30/30): Seed to Harvest Garden Planner

These already cover: garden, planner, seed, harvest, grow, food. Keep them.

## Keywords, English (U.S.) (99/100)

```
vegetable,veggie,planting,calendar,frost,starting,journal,tracker,reminder,watering,raised,bed,herb
```

What changed from 1.1.0:
- **Dropped:** plant, care (these pull in houseplant searches, which the big plant-ID apps win), and
  organic, fruit, tomato (moved to the Spanish (Mexico) field below).
- **Added:** journal, tracker, reminder, watering. These match features people search for ("garden
  journal", "harvest tracker", "watering reminder"). Combined with the name and subtitle they also
  form phrases like "vegetable garden planner", "planting calendar", "seed starting" and "raised bed
  garden".

## Spanish (Mexico) localization: a second keyword field

In App Store Connect: open the 1.1.4 version page (it must say "Prepare for Submission"), click the
language menu at the top right (it says "English (U.S.)"), and pick **Spanish (Mexico)** to add it.
Keywords, description and screenshots go on that version page. Name and subtitle go on
App Information (under General), with the same language menu at the top right. The app is in
English, so keep the name and subtitle in English. People in Mexico see them, and they're accurate.

- **Name:** GardenWise: Grow Your Own Food
- **Subtitle:** Seed to Harvest Garden Planner
- **Keywords** (99/100):

```
homestead,schedule,tomato,recipe,fruit,organic,indoor,seedling,sow,backyard,huerto,siembra,semillas
```

The last three are what Spanish-speaking gardeners in the US search ("huerto" = vegetable garden,
"siembra" = planting, "semillas" = seeds). The Spanish (Mexico) localization also needs a
description and screenshots. Paste the English description and use the same screenshots.

## Promotional text (148/170), editable any time without review

```
Seed-starting season is almost here. See exactly when to start tomatoes, peppers and more indoors, timed to the real frost history in your backyard.
```

## What's New in 1.1.4

```
A whole new look, and a kitchen to go with your garden.

• A warm, bold new design with real crop photos
• Cook what you grew: a simple recipe for each crop, plus how to keep it fresh
• Log a pick by count, by the handful, or by weight, and see what it would cost at the store
• Write garden notes on the Harvest tab, each one dated
• Add a photo opens the camera right away
• Better seed-starting dates: warm-weather crops now wait for warm nights, not just the last frost
• Finding your location is faster and more reliable
• Lots of small fixes and polish
```

## Description (2547/4000), updated for 1.1.4

Not searched, but it's what people read before downloading. Changes from 1.1.0: 69 crops, warm-night
seed timing, "Rained? Skip watering", logging by count/handful/weight with store prices, recipes and
storage, dated notes.

```
Grow your own food. Start with a seed. End with a meal.

GardenWise is the garden planner for anyone who wants to grow their own vegetables, herbs, and fruit, even if you've never grown anything before. Tell it where you live and what you'd like to grow. It tells you what to plant, when to start seeds, and what to do each week, all timed to the real frost history in your backyard, not a generic zone map.

KNOW WHAT TO GROW
• Suggestions for what grows well where you live, sorted by when to plant
• 69 crops: vegetables, herbs, berries, and fruit trees, from tomatoes and kale to lemons and figs
• Spring and fall planting windows worked out from your local frost dates

START WITH A SEED
• Start-indoors, harden-off, and transplant dates for every crop
• Warm-weather crops wait for warm nights, not just the last frost
• Seed Starting 101: what you need and how to do it, in five short steps
• Buying seedlings instead? Skip the indoor steps with one tap

GROW MORE FOOD
• A watering plan for your bed size, sun, and drip or hand watering. Rained? Skip watering.
• Feeding reminders for each crop, with an organic fertilizer suggestion
• Frost alerts that name exactly which plants to cover tonight
• Diagnose a plant: a quick step-by-step check when something looks wrong, and what to do about it

END WITH A MEAL
• Harvest alerts so you pick at the right time
• Log a pick by count, by the handful, or by weight, and see what it would cost at the store
• A simple recipe for each crop, plus how to keep it fresh
• Dated garden notes and photos, to look back on next year

REMINDERS THAT DON'T NAG
• A notification only on days there's a real job to do
• Nothing due? No notification

FREE AND PRO
GardenWise is free for up to four crops, with every feature included: suggestions for what to grow, planting and seed-starting dates, a watering plan, reminders to feed, protect, and harvest, Diagnose a plant, recipes, and your harvest log.

GardenWise Pro removes the four-crop limit, so you can grow everything you want, including apples, citrus, figs, olives, and avocado. Pro is available monthly or yearly, each starting with a 14-day free trial, or as a one-time lifetime purchase.

After the free trial, subscriptions are charged to your Apple ID account and renew automatically unless cancelled at least 24 hours before the end of the current period. Manage or cancel anytime in your Apple ID settings.

Privacy Policy: https://gardenwise.io/privacy.html
Terms of Use: https://www.apple.com/legal/internet-services/itunes/dev/stdeula/
```

## In-App Event: seed-starting season

In App Store Connect: your app > In-App Events > Create. An event gets its own card in search
results, on your product page and on the Today tab, and Apple's editors pick events to feature.
Apple's limit as I understand it: an event runs up to 31 days, and you can publish it up to 14 days
before it starts. Check the dates in App Store Connect when you set it up.

Suggested schedule: **Jan 10 to Feb 9** (peppers and onions go in early), then a second event,
"Spring Planting Season", **Feb 10 to Mar 12**.

- **Reference name** (internal): Seed starting 2027
- **Event name** (20/30): Seed Starting Season
- **Short description** (43/50): Know which week to start each seed indoors.
- **Long description** (117/120): See which week to start each seed indoors where you live, from peppers and onions in late winter to squash in spring.
- **Badge:** New Season
- **Event purpose:** Attract new users (also tick "Keep active users informed")
- **Priority:** Normal
- **Who it's for:** All users
- **Deep link:** none (opens the app normally)
- **Event card media (16:9):** `app-store/event-seed-starting-1920x1080.jpg` (no text on it, as Apple
  asks: it shows the name and description itself)
- **Event details page media (9:16, 1080x1920):** `app-store/event-details-1080x1920.jpg` (four
  produce cards on pine, no text; the bottom third is left empty for Apple's name and description)
- **Publish date:** Dec 27, 9:00 AM (14 days before the start, so the event shows as "Upcoming")
- **Event start:** Jan 10, 12:00 AM. **Event end:** Feb 9, 11:59 PM

## Apple Search Ads (optional, small budget)

Start with Search Ads Advanced, about $5 to $10 a day, exact match on our own terms:
seed starting, planting calendar, vegetable garden planner, garden planner, when to plant,
frost dates, garden journal, harvest tracker.

The keyword planner also shows Apple's popularity score (5 to 100) for each term. Use it to check
the keyword choices above, and swap in better words next version.
