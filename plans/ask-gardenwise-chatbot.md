# Ask GardenWise (garden expert chat): plan

Status: planned, not built. Decided 2026-11-12 to wait.

## When to build
Early February 2027, or once there are a few paying subscribers, whichever comes first.
Questions peak February to April (seed starting and planting), which also lines up with the
seed-starting featuring nomination window (Jan 4 to Mar 31, 2027).

## What users get
- An "Ask GardenWise" button on Home and on each plant's page (opens with that crop's context).
- Answers that know their crops, planting dates, frost dates, weather and location.
- Later: attach a photo ("what's wrong with this leaf?"), tying into Diagnose a plant.

## Free vs Pro
- Free: 3 questions a day.
- Pro: 20 questions a day.

## How it's built
1. New endpoint on the existing Cloudflare worker (the one behind the weekly email). The AI API
   key lives only on the server, never in the app.
2. Server-side limits: per device per day, plus a global daily budget.
3. System prompt: GardenWise tone, beginner friendly, plain language, no em dashes; safety rules
   (never guess on whether a plant is safe to eat, follow product labels for sprays, say when unsure).
4. Garden context sent with each question: crops, planted dates, frost dates, weather, location.
5. Simple chat screen with a "3 questions left today" counter.
6. Update the privacy policy and App Store privacy details (questions go to an AI provider).

## Cost safeguards (before launch)
- Set a hard monthly spending limit in the AI provider's account settings first.
- Global daily budget on the server, starting at $1/day; when reached, reply "Ask again tomorrow".
- Per-device daily caps (above).

## Model and cost (Nov 2026 prices, typical question with garden context and a medium answer)
| Model | Per question | 1,000 questions |
|---|---|---|
| Claude Haiku 5.5 | about $0.001 | about $1 |
| Claude Sonnet 5.5 | about 1 to 2 cents | about $10 to $20 |
| Claude Opus 5.5 | about 2 to 4 cents | about $20 to $40 |

Photos cost a bit more. Re-check prices and pick the model when building; test answer quality on
real garden questions before choosing.

## Effort
About 1 to 2 sessions to build and test, plus one App Store review.
