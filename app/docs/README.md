# docs

The written record of what cuti2u must do, how it is built, and what has actually been proven. Read these before changing behaviour, and update them in the same pull request as the change.

| File | Read it for |
|---|---|
| `REQUIREMENTS.md` | The requirement register: ID, priority, acceptance criteria, status. Every feature traces to an ID. |
| `DESIGN.md` | Architecture, data flow, data inventory (what is stored, where, why) and design brief. |
| `FALLBACKS.md` | Every external dependency (ILMU, Turnstile, Google, D1, the browser) and what happens when it fails. |
| `TRACEABILITY.md` | Requirement to code to test mapping. |
| `VERIFICATION.md` | The honest test report: what was verified and how, bugs found and fixed, **and what was not verified**. Newest section is at the bottom. |
| `TRIPS_DRAFT.md` | Requirements and design for sign-in and trips (R17 to R29), including the owner's decisions. |
| `screenshots/` | Evidence images written by the browser tests (layout, trips, popovers). Safe to delete and regenerate with `npm run test:e2e`. |

## Rules

1. **New or changed behaviour:** add or update its row in `REQUIREMENTS.md`, then `TRACEABILITY.md`.
2. **New external dependency:** add it to `FALLBACKS.md` with the failure behaviour, and test that behaviour.
3. **After a test round:** append to `VERIFICATION.md`. Use these statuses only: Verified, Partly, Not verified, Not built, Failed. Never write "works" for something you did not run.
4. **Personal data:** if you store anything new, add it to the data inventory in `DESIGN.md` (item, where, why, requirement) and make sure account deletion removes it.
5. Keep screenshots out of review noise: regenerate them, do not edit them by hand.
