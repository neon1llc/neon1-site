# v1.0.0 usability kit

Moderated usability tests for 1NEON and bright before v1.0.0: ten tasks people do on day one, start states made on dev, and a facilitator guide. A round answers one question per task, so the fixes before v1.0.0 come from what people did rather than what we guessed.

| File | Holds |
|---|---|
| [scenarios-1neon.md](scenarios-1neon.md) | U1 to U6: a small-business owner finds what's waiting, asks for help, chooses an option, sends a file, pays a deposit, and signs off on finished work |
| [scenarios-bright.md](scenarios-bright.md) | B1 to B4: a parent sets up a child, checks progress, asks to move a session, and stops tutoring while keeping the lessons |
| [facilitator-guide.md](facilitator-guide.md) | One page: before the round, setup, script, prompts, closing |
| [session-notes.md](session-notes.md) | Results per task and a problem sheet with one column per participant |
| [seed/](seed/README.md) | The start states for dev, and tests that check them on memory storage |
| [files/lantern-lane-sales-export.csv](files/lantern-lane-sales-export.csv) | The made-up file U4 uploads |

## A round

1. Recruit five people per product.
2. Dry-run every task on dev the day before, after seeding.
3. Seed before each session, run the tasks in order, and take notes on the sheet.
4. Merge the sheets, rank problems by how many people hit them and how badly, and turn the top ones into issues.
5. Fix, then run the same tasks again with new people.

## Where it comes from

- Task cards that set a goal without the screen's words, realistic and actionable: Nielsen Norman Group, [Turn User Goals into Task Scenarios for Usability Testing](https://www.nngroup.com/articles/task-scenarios-usability-testing/).
- Session shape (a script, think-aloud, not leading, open follow-ups, 30 to 60 minutes, 15 minutes between sessions): GOV.UK Service Manual, [Using moderated usability testing](https://www.gov.uk/service-manual/user-research/using-moderated-usability-testing).
- Five people per round, then test again after fixing: Nielsen Norman Group, [Why You Only Need to Test with 5 Users](https://www.nngroup.com/articles/why-you-only-need-to-test-with-5-users/).
- Ease after each task on a seven-point scale: MeasuringU, [the Single Ease Question](https://measuringu.com/evolution-of-seq).
- One sheet with a column per participant, so patterns show as rows fill: Tomer Sharon's [Rainbow Spreadsheet](https://www.smashingmagazine.com/2013/04/rainbow-spreadsheet-collaborative-ux-research-tool/). The four-step severity scale follows Nielsen's severity ratings, without its zero.
- Start states: 1NEON's MATRIS fixture and reset script (`docs/matris.md` in neon1-1NEON), and bright's scenario driver and JSONL format (`docs/scenarios/README.md` in neon1-bright).

## Limits

- Sessions use dev, behind its gate, with neon1's test inbox for codes. A participant never signs in with their own address.
- bright's consent step is a test of the screens only. Its verification method is still open with counsel (bright `docs/safeguarding-checklist.md`, item D-04).
- bright has no dev branch or production stack yet, so its tasks run against whatever build is on `dev.neon1.tech/bright/` that day. The dry run catches a build that has moved.
