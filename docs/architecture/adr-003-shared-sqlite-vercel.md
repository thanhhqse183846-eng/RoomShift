# ADR-003: Shared durable SQLite for the deployed Next.js application

Date: 2026-12-04. Decision authorized by the user after production reproduction.

The deployed Next.js APIs opened separate `/tmp/roomshift.db` files. A successful lecturer POST returned `req-ecc1e2ec`, while 12 independently authenticated coordinator reads saw no request or notification. Vercel function-local files do not provide a shared application database. The existing design requires one transactional SQLite store.

Use Turso/libSQL, provisioned through Vercel Marketplace on Starter ($0/month, no overage plan), in region hnd1. The user accepted marketplace terms in the browser. Production credentials remain in Vercel environment variables. Local development and isolated tests retain node:sqlite.

The existing domain services use synchronous SQLite transactions throughout. A narrow database interface and a worker owning the official libSQL client preserve those transaction boundaries without rewriting domain rules. BEGIN IMMEDIATE maps to a libSQL write transaction; all statements until COMMIT/ROLLBACK use that same transaction. Independent API workers connect to the same primary database. A bounded synchronous bridge has a 60-second timeout and closes its worker after timeout; it never retries a write of uncertain outcome. A failed network commit must be resolved by re-reading the request, using existing idempotency rules.

Bootstrap the empty shared database once, atomically, with the current schema and synthetic demo data. Runtime does not seed or rebuild shared tables. Bootstrap refuses an unknown existing schema and preserves initialized data. Subsequent schema changes require explicit versioned migrations. Vercel must fail closed when shared database configuration is missing, instead of silently starting an empty local database.

Verification must cover multiple independent connections, rollback, FK enforcement, idempotent approvals, correct recipient notifications, and real HTTP/browser flows after deployment. Local SQLite passing alone does not establish serverless correctness. The tradeoff of preserving synchronous domain code is one in-flight operation per Node event loop and extra network round trips; keep transactions short and measure deployed response times.
