# 1NEON usability tasks: a small-business client

Six tasks for one session, in this order. The participant plays Dana Ruiz, owner of Lantern Lane Bakery and the decision maker on its projects with neon1. The start states come from [`seed/1neon-usability.ts`](seed/1neon-usability.ts) (version 1.0.0), run before every session.

## What the bakery holds at the start

| Project | Stage | What waits on Dana |
|---|---|---|
| ORDER-1 Online orders straight to the kitchen | Decide | Proposal with option A (kitchen printer, $650 fixed) and option B (kitchen screen, $1,200 to $1,680 estimate, recommended). A file request for last month's sales export, due in 2 days |
| BOOKS-1 Bookkeeping in one place | Build | Deposit invoice INV-BOOKS-1-01 for $700, due in 5 days |
| MENU-1 Menu and hours on the website | Hand over | Three delivered handover steps, waiting for acceptance |

Dana signs in as `neon1llc.test+usability.druiz@gmail.com`. Sam Okafor (shift manager, editor) is there so the organization looks lived in. Every approval asks Dana to confirm it's her, so U3 and U6 each need a second emailed code.

## Format

Each task has a goal (the question it answers for us), a start state, the card the participant reads, success criteria, and what to watch for. Cards describe the situation and the outcome, never the screen's own words (after the Nielsen Norman Group's task-scenario guidance). Results are Complete (done without help), Partial (done with one prompt, or done with a stated gap), or Fail. After each task ask the Single Ease Question (1 very difficult to 7 very easy) and one follow-up.

---

## U1. Find what's waiting

**Goal:** Can a client who just signed in tell what neon1 needs from them, and by when?

**Start:** Signed out, on `dev.neon1.tech/1NEON/`. Seed just run.

**Card:** "You run Lantern Lane Bakery and work with neon1 on a few tech projects. You have 10 minutes before the morning rush. Sign in and find out whether neon1 needs anything from you, and by when. Just find out for now. Don't act on anything yet."

**Success:** Signs in with the emailed code (you read it out), then names all four: a choice between two options for online orders, a sales file due in 2 days, a $700 invoice due in 5 days, and sign-off on the website work. Complete is all four within 5 minutes. Partial is two or three, or one prompt. Fail is fewer than two.

**Watch for:**
- Where they look first, and whether Home answered the question without a click.
- Whether they read due dates, and which item they call most urgent.
- What they think "handover" means.
- Any hesitation at the email code step.

**Follow-up:** "Which of these would you do first, and why?"

## U2. Ask for help with something new

**Goal:** Can a client raise a new problem so neon1 gets what it needs to act?

**Start:** Signed in, on Home.

**Card:** "Since last week, the card reader at the front counter drops off the Wi-Fi two or three times a day. You want it fixed by the end of next week. Let neon1 know."

**Success:** neon1 receives a request that names the card reader, how often it happens, and the deadline, by any route. Note the route: a new project, a request inside an existing project, Contact, or Neo. Complete is all three facts, unaided. Partial is a missing fact or one prompt. Fail is nothing sent.

**Watch for:**
- Whether they start a new project or put it under ORDER-1.
- How they read the request sentence ("I'd like to ... for ..."), and whether the "how often" and "due" choices fit what they meant.
- Whether they know it was sent and what happens next.

**Follow-up:** "What do you expect neon1 to do now?"

## U3. Choose an option

**Goal:** Can a decision maker compare two options and approve one, knowing what it costs?

**Start:** Signed in, on Home.

**Card:** "neon1 sent you two ways to get online orders to the kitchen. You want orders to stop sitting at the counter, and you don't want to spend more than you need to. Pick the one you'd go with and approve it."

**Success:** Approves either option, with the confirmation code and their typed name. Then answers "What will this cost, and what do you pay first?" in line with the screen (A is $650 fixed with half paid first. B is an estimate of $1,200 to $1,680, plus about $18 a month, with a deposit first.). Complete is approved and both answers right. Partial is approved with a wrong cost answer, or one prompt. Fail is not approved.

**Watch for:**
- Whether they read both options or go straight to the recommended one.
- Whether "estimate" against "fixed" is understood, and whether the $18 monthly cost is noticed.
- Their reaction to the second code and to typing their name as a signature.
- Whether they use the conditions field, and what they write.

**Follow-up:** "How sure are you about what you just agreed to?"

## U4. Send the file neon1 asked for

**Goal:** Can a client answer a file request from where it's asked?

**Start:** Signed in, on Home. `files/lantern-lane-sales-export.csv` is on the laptop's desktop.

**Card:** "neon1 asked you for last month's sales from the register. Your register saved the export to the desktop of this laptop. Get it to neon1."

**Success:** The file is uploaded against the file request, and the request shows as answered. Complete is that, unaided. Partial is the file uploaded to Files but not tied to the request, or one prompt. Fail is not uploaded.

**Watch for:**
- Whether they go from Home straight to the request or hunt through the project.
- File picker or drag and drop, and any trouble with either.
- How they know it worked.

**Follow-up:** "If you'd sent the wrong file, what would you do?"

## U5. Pay what's due

**Goal:** Can a client find and pay a deposit invoice?

**Start:** Signed in, on Home. Hand over a card that reads: Stripe test card 4242 4242 4242 4242, any future expiry, any three-digit code, any ZIP.

**Card:** "neon1 has started on your bookkeeping. Pay what's due now with the business card on this slip."

**Success:** INV-BOOKS-1-01 shows paid or payment started, for $700. Complete is that, unaided, and they can say what the $700 is for. Partial is paid with one prompt, or unsure what it's for. Fail is not paid.

**Watch for:**
- Whether "deposit" and "half up front" read clearly against the $1,400 total.
- Leaving for Stripe's payment page and coming back: whether they trust it and know they're done.
- If dev offers to save the card for later invoices, whether they understand what that allows.
- What they expect as a receipt.

**Follow-up:** "When will neon1 ask you for the rest?"

If the invoice offers no online payment (dev without Stripe test keys), stop the task, record it as an environment problem, and ask how they would pay.

## U6. Sign off on finished work

**Goal:** Does a client understand what accepting a handover commits them to?

**Start:** Signed in, on Home.

**Card:** "neon1 says your website's menu and hours work is finished. Sam has already used it twice. If you're happy with it, sign off on it."

**Success:** Accepts the handover (all three steps) with the confirmation code and their typed name, then answers "What did you just agree to?" with the gist: the work is finished as delivered. Complete is accepted and a fair answer. Partial is accepted and unsure, or one prompt. Fail is not accepted.

**Watch for:**
- Whether they open the three steps before accepting.
- Whether they fill in "How did it go?", and what they think ticking "neon1 may quote this" allows.
- What they expect next: a final invoice, a fix period, or nothing.

**Follow-up:** "If something broke next week, what would you do?"
