# Facilitator guide

One page for whoever runs a session. Tasks: [1NEON](scenarios-1neon.md) U1 to U6, [bright](scenarios-bright.md) B1 to B4. Notes: [session-notes.md](session-notes.md).

## Before the round

- Recruit five people per product (Nielsen: five find most of the problems a round can find). 1NEON: owners or managers of a small business who buy outside help. bright: parents of a child under 13.
- Do a dry run of every task yourself on dev, on the laptop you'll use, the day before. Fix or note anything the environment breaks (online payment above all).
- Prepare: the task cards printed one per page, the Stripe test card slip for U5, `files/lantern-lane-sales-export.csv` on the desktop for U4, a consent form for recording, and the notes sheet.
- Book 60 minutes a session and at least 15 minutes between sessions.

## Setting up each session

- 1NEON: run `seed/1neon-usability.ts` (see [seed/README.md](seed/README.md)). bright: run `seed/bright.mjs` and write down the address it prints.
- On the test laptop, sign in to the dev site's gate first, so the participant never sees it. Open a clean browser profile at the task's start page. For B1, open a second window labeled "Theo's tablet".
- Open neon1's test inbox (neon1llc.test@gmail.com) on your phone or a second screen the participant can't see. Sign-in and confirmation codes land there, and you read each one out.
- Start recording only after the participant agrees.

## Opening script

"Thanks for coming. We're testing the product, not you. If something is hard, that's what we need to find. Please think out loud as you go: what you're looking for, what you expect, what surprises you. I'll mostly stay quiet. You'll play a made-up person, so please use their name and never your own details. Nothing you do here reaches a real business or family."

## During each task

- Hand over the card, and ask them to read it out loud. Start the clock when they finish reading.
- Don't lead. If they ask how, answer with a question: "What would you try?" "What are you looking for?"
- Prompt only after two minutes stuck, once, as neutrally as you can ("Is there anywhere else you'd look?"). A prompt makes the result Partial.
- End the task when they say they're done, give up, or pass 8 minutes. Don't tell them whether they succeeded.
- Ask the Single Ease Question: "Overall, how easy or difficult was that, from 1, very difficult, to 7, very easy?" Then the task's follow-up.
- When an opinion comes up, ask "What makes you say that?"

## Closing

Ask what was hardest, what they'd change first, and whether they'd use it for real. Thank them, give the incentive, and stop the recording.

## Right after

- Fill in the notes sheet within the hour: result, time, and score per task, and each problem with what they did and said.
- After the round, merge every session into one sheet and rank problems by how many people hit them and how badly.
- Keep recordings and consent forms with the round's notes, and delete recordings by the date the consent form names.
