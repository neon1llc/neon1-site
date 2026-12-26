# bright usability tasks: a family

Four tasks for one session, in this order (B4 signs Ava's tablet out, so it goes last). The participant plays Jordan Lee, a parent whose daughter Ava, eight, has been in tutoring for a week. The start state is a new family made by [`seed/bright.mjs`](seed/bright.mjs) from [`seed/bright-family.jsonl`](seed/bright-family.jsonl) (BRT-U01), once per session.

## What the family holds at the start

- **Jordan:** a neon1 account at `neon1llc.test+bright.<run>.jlee@gmail.com`, with the weekly email on. The seed prints the address.
- **Ava, eight:** consent for Learning and Teaching (not AI drafts), signed in on "Ava's tablet". Place value practiced with every answer right. Mental math practiced with three wrong in a row.
- **Tutoring:** the subject Math: number sense. Two sessions done, 8 days ago and yesterday, each with a recap. Yesterday's says adding 9 is still tricky, and asks for two short rounds of mental math before the next session. The next session, Estimating, is in 6 days at 4:00 PM Eastern. One open assignment, Mental math practice, due in 3 days. One message from the tutor.

Bright's tutor appears in the product as Pradeep. In the test the tutor account is neon1's own test account, so nothing reaches a real family.

## Format

As for 1NEON ([scenarios-1neon.md](scenarios-1neon.md)): goal, start, card, success, what to watch for, then the Single Ease Question and one follow-up. Results are Complete, Partial, or Fail.

---

## B1. Set up a younger child

**Goal:** Can a parent add a child, give the right consent, and get the child signed in on their own device?

**Start:** Signed out, on `dev.neon1.tech/bright/signin/` in the main window. A second browser window, labeled "Theo's tablet", is open on `dev.neon1.tech/bright/` and signed out.

**Card:** "Your son Theo is six. He wants to do the free math lessons his sister uses. You're happy for him to do lessons, but you don't want him tutored. Set him up so he can start on his tablet, the other window."

**Success:** Theo is added, consent covers Learning only (not Teaching or AI drafts), and the "Theo's tablet" window shows Theo signed in. Complete is all three, unaided. Partial is Teaching or AI drafts also ticked, or the tablet not signed in, or one prompt. Fail is Theo not added.

**Watch for:**
- The email code sign-in, and whether they expect a password.
- Whether they read the notice, and how they read each of the three consent boxes, AI drafts above all.
- How they get the one-time code or QR code onto the tablet, and whether they understand it lasts 30 days.
- Whether they say out loud that Theo will not be tutored.

**Follow-up:** "What did you just agree to for Theo?"

## B2. See how Ava is doing

**Goal:** Can a parent learn what's going well and what needs work, without asking the tutor?

**Start:** Signed in as Jordan, on Home.

**Card:** "Ava has had two tutoring sessions. Your partner asks how she's getting on in math. Find out enough to answer: what's going well, and what she needs to work on."

**Success:** Says that place value is going well and mental math needs work (adding 9 is tricky), and that she should do two short rounds of mental math before the next session. Complete is all of it, unaided. Partial is one of the two, or one prompt. Fail is neither.

**Watch for:**
- Whether Home's family card is enough, or they open Ava's tutoring page.
- Whether the practice results (right and wrong answers) are found and read the same way as the recap.
- Whether they look for the weekly email, and where.
- Words they use for progress, to compare with the screen's own.

**Follow-up:** "What would you want to see here every week?"

## B3. Ask to move the next session

**Goal:** Can a parent find the next session and reach the tutor about it?

**Start:** Signed in as Jordan, wherever B2 ended.

**Card:** "You've just found out Ava has a dentist appointment at the time of her next tutoring session. Ask the tutor to move it."

**Success:** A message to the tutor in Ava's conversation that names the next session (its day, or "next week's") and asks to move it. Complete is that, unaided. Partial is the right session found but no message, or one prompt. Fail is neither.

**Watch for:**
- Whether they can say when the next session is before they write.
- Whether they look for a reschedule control first, and where.
- Their answer to "Who do you think can read that message?" (Ava, Jordan, and the tutor all can).

**Follow-up:** "How would you expect to hear back?"

## B4. Stop tutoring, keep the lessons

**Goal:** Can a parent end tutoring without losing a child's lessons, and do they understand what withdrawing consent does?

**Start:** Signed in as Jordan, wherever B3 ended.

**Card:** "After the holidays you'd like to stop Ava's tutoring for now. She should keep doing the free math lessons. Make that change."

**Success:** Ava's consent covers Learning only, Teaching is off, and no erasure is pending. Bright has no stop-tutoring control for a parent, so the path is withdrawing consent and then giving it again for Learning only, which also signs Ava's tablet out. Complete is that end state, unaided. Partial is a message asking the tutor to stop (a fair real-world answer: record it, then ask "Could you do it yourself here?"), or one prompt. Fail is consent withdrawn and left withdrawn, which schedules Ava's data for erasure in 30 days, or nothing changed.

**Watch for:**
- Where they look first: Ava's tutoring page, Family, or Account.
- Their reaction to the withdraw warning ("erased 30 days later unless you give consent again").
- Whether they notice the tablet is signed out and that Ava needs a new code.
- Whether they would have done this at all, or asked the tutor instead.

**Follow-up:** "What do you think happened to Ava's work?"
