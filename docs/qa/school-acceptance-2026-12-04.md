# School acceptance: RoomShift, 2026-12-04

Scope: existing Next.js application deployed at roomshift-blond.vercel.app. Keep its layout and workflows; fix demonstrated inconsistencies. Tracker: issue #50.

## Reproduced causes and fixes

1. Production POST returned `req-ecc1e2ec`; 12 independent coordinator reads returned no request or notification. Function-local `/tmp/roomshift.db` stores are isolated and ephemeral. User approved a shared durable free database. Turso Starter ($0/month, not an overage plan) was provisioned through Vercel after the user accepted terms. Schema v1 and 22 tables were initialized atomically; existing initialized data is never overwritten. See ADR-003.
2. A browser test delayed the PENDING response until after APPROVED loaded. The late response replaced the approved queue. Coordinator loading now accepts state updates only from the latest load generation.
3. An actual SQLite trigger caused notification insertion to fail after approval. Repeating the same approval left the student inbox empty. Idempotent approval now retries the outbox; authenticated student inbox access also retries committed pending/failed delivery without requiring another coordinator action. Tests assert one room change and exactly one notification per enrolled recipient, none for another class.
4. UTC notification timestamps displayed as UTC wall time; a UTC session crossing the Vietnam day boundary was missing from the local-date filter. Shared formatting and the coordinator date filter now use Vietnam time.
5. Removed `(US-27)` from the system settings heading. Chromium confirmed Be Vietnam Pro loads correctly. Retained that font, both themes and layout; raised 10/11px labels to 12px and improved muted/accent text contrast.
6. Existing signed cookies retained coordinator access after account deactivation, deletion or role revocation. Three failing tests reproduced this. Authentication now revalidates the current active account and role against shared storage on every authenticated request.
7. Preview runtime logs reported a missing native SDK loader. Remote connections now explicitly use the official HTTP entry, while file-backed adapter tests retain the Node/native entry. This avoids a native runtime dependency for Turso.
8. CI failed inside the Google font loader while extracting a file extension from an upstream font URL. The exact existing font families and weights are now hosted locally with their upstream OFL licenses; no Google CSS fetch is required during build.

## Verification completed before publishing

- Three real Chromium flows passed against an isolated production build and a new SQLite database: response ordering; lecturer UI submit → coordinator UI claim/approve → reload → lecturer/student schedule and inbox; UI rejection with no schedule/student-notification change, HTTP ownership/role checks, claim exclusion and repeated rejection.
- Screenshots captured for submission, selection, approval, student inbox, reloaded lecturer schedule, rejection and filter ordering. CI retains `test-results/` as the `school-acceptance-browser-evidence` artifact.
- `ROOMSHIFT_E2E_BASE_URL` runs the same browser assertions against a deployed URL without starting/rebuilding a local server. It exercises seeded synthetic demo accounts/sessions; it must not be aimed at institutional live data without isolated fixtures.
- Shared adapter tests use independent libSQL clients and reconnect: visibility, rollback, atomic approval and unique notifications. A direct read-only check against real Turso verified two connections see schema v1, 8 synthetic users, and FK enforcement enabled.
- Targeted failing tests were observed before each nontrivial fix. Full regression, build/typecheck and browser CI run on the PR; their result must be recorded from the exact tested commit before claiming acceptance.

## Remaining release checks

- Verify packaged worker/SDK on a Vercel preview and repeat cross-role HTTP/browser checks against shared storage after production deployment.
- Record final CI, deployed commit, production consistency samples and runtime limitations. Local test success does not certify Vercel function behavior.
- Old function-local SQLite data cannot be treated as a reliable consolidated history. The reproduced QA request is synthetic; no institutional data has been bulk deleted or migrated from inconsistent temporary instances.
