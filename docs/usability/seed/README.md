# Seeding the start states

Two seeds, one per product. Each writes only its own made-up records on dev and leaves every other record alone. Both ran against dev on December 22, 2026: the 1NEON seed twice (the same organization and client IDs both times), and the bright seed once (22 events, 0 divergences). Run each before every session.

## 1NEON: Lantern Lane Bakery

[`1neon-usability.ts`](1neon-usability.ts) builds one test organization, `[test] Lantern Lane Bakery` (slug `usability-lantern`), with the projects in [scenarios-1neon.md](../scenarios-1neon.md). It runs from a 1NEON checkout, beside MATRIS's own script, with an admin AWS profile:

```sh
cp docs/usability/seed/1neon-usability.ts ../neon1-1NEON/apps/api/src/scripts/usability.ts
cd ../neon1-1NEON/apps/api
AWS_PROFILE=neon1 npx tsx src/scripts/usability.ts          # says what it would do
AWS_PROFILE=neon1 npx tsx src/scripts/usability.ts --yes    # deletes and rebuilds the bakery
```

Run it before every session. It finds the bakery by its slug, deletes the bakery's own rows and files, and writes it again with the same organization ID and client ID, then makes sure Dana and Sam can sign in. It targets only `1neon-dev` and `neon1-1neon-docs-dev` and refuses any table or bucket not named `-dev`. The organization is a test one, so it stays out of neon1's notices, counts, and All clients. Writing sends no mail. Dev's own hourly passes may later email reminders about the open invoice and file request, and they land in neon1's test inbox.

Check it with no AWS access, against the real API on memory storage:

```sh
cp docs/usability/seed/1neon-usability.ts      ../neon1-1NEON/apps/api/src/scripts/usability.ts
cp docs/usability/seed/1neon-usability.test.ts ../neon1-1NEON/apps/api/src/usability.test.ts
cd ../neon1-1NEON/apps/api && npx vitest run src/usability.test.ts
```

The test checks that every page opens for Dana and Sam, that Dana's Home waits on exactly four things (choose, upload, pay, accept), and that U3 and U6 go through the API as Dana.

## bright: the Lee family

[`bright.mjs`](bright.mjs) replays [`bright-family.jsonl`](bright-family.jsonl) through bright's own scenario driver (`scripts/replay-scenario.mjs` in neon1-bright, on `feat/bright-experience` or later). Each run makes a new family with its own guardian address, so a session never inherits another's changes. The family lives at real time with no test clock: the file's `{ago:8d 16:00}`, `{in:6d 16:00}`, and `{date:+3d}` marks become moments in New York time before the driver reads it.

```sh
node docs/usability/seed/bright.mjs --bright ../neon1-bright --plan     # no network: fills the times and lists the events
MACHINE_KEY=$(security find-generic-password -s neon1/dev-machine-key -w) N1_GATE_STATE=<gate state file> \
  node docs/usability/seed/bright.mjs --bright ../neon1-bright          # makes the family on dev.neon1.tech
```

It refuses a base that isn't a dev site, prints any event that differs from what the file expects, and ends by printing Jordan's sign-in address. Each run adds one planned session, six days out, to the shared test tutor's calendar. Cancel it after the round if those times matter to anyone else on dev.

Check it with no network, against bright's real app on memory storage:

```sh
cp docs/usability/seed/bright-family.test.ts ../neon1-bright/apps/api/src/usability.test.ts
cd ../neon1-bright/apps/api && NEON1_SITE=../../../neon1-site npx vitest run src/usability.test.ts
```

The test replays the family with no divergence, then takes each task's main path as Jordan: adding Theo with Learning only and signing him in, reading Home, writing to the tutor, and withdrawing and re-giving consent for Learning only.
