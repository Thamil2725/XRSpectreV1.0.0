# XRSpectre API

Express 5 + Prisma 7 (PostgreSQL via the `@prisma/adapter-pg` driver adapter).
See the [repository README](../../README.md) for deployment and setup.

## Scripts

| Command | Does |
|---|---|
| `npm run dev` | Start with auto-reload (nodemon) |
| `npm start` | Start the server |
| `npm run start:prod` | `prisma migrate deploy` → seed admin → start (what Render runs) |
| `npm run seed` | Create/update the single admin account from `ADMIN_*` env vars |
| `npm run prisma:migrate` | Create a new migration after editing `prisma/schema.prisma` |
| `npm run prisma:deploy` | Apply pending migrations |
| `npm run test:smoke` | End-to-end API checks against a running server (use a test database) |

## Layout

```
src/
  app.js              Express app: security headers, rate limits, routes, SPA serving
  server.js           HTTP server + graceful shutdown
  config/             Environment validation, Prisma client
  middleware/         Auth (JWT + live account check), error handling
  routes/             URL → controller wiring (role checks live here)
  controllers/        Request handlers
  services/           execution/ (onlinecompiler / judge0 / piston / docker / stub), grading/ (incl. AI
                      evaluation), reports/ (attempt reports + PDF, test analysis)
  lib/                Generic helpers: auth, validation schemas, formatting, concurrency
  domain/             Test lifecycle rules (testPolicy.js), code wrappers/templates,
                      mentor and org scoping
prisma/
  schema.prisma       Data model
  migrations/         SQL migrations (applied with `prisma migrate deploy`)
  seed.js             Single admin account
sandbox-runner/       Docker image used by EXECUTION_PROVIDER=docker
scripts/              e2e-smoke.mjs, and a helper to install runtimes into a local Piston
```

## Roles

- **ADMIN** — manages organisations, students, mentors, question pools and tests.
- **STUDENT** — self-signup (or bulk upload by an admin); takes tests whose
  audience matches their institution **and** department **and** batch.
- **MENTOR** — sees the students in their contract's institution/departments/
  batches and writes tests for them, which an admin must approve.

## Test lifecycle

```
Admin tests:   DRAFT ──schedule──▶ SCHEDULED
Mentor tests:  DRAFT ──submit──▶ PENDING_REVIEW ──approve──▶ SCHEDULED
                                       └────reject────▶ REJECTED
```

Students only see published tests. A mentor's change to a submitted or
approved test sends it back to DRAFT, so students only ever get the version
an admin approved. Questions on a published test cannot be edited or removed
(admins may still add new ones), mentors cannot change a test once it has
started, and a running test's window can only be extended. The rules live
in `src/domain/testPolicy.js`.
