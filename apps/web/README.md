# XRSpectre — Frontend

React 19 + Vite single-page app. See the [repository README](../../README.md)
for deployment and full setup.

## Development

```bash
npm install
npm run dev        # http://localhost:5173 — /api is proxied to http://localhost:4000
```

Start the API first (`apps/api`, `npm run dev` — or `npm run dev:api` from the repo root).
To proxy to a different backend: `VITE_DEV_API_TARGET=http://host:port npm run dev`.

## Build

```bash
npm run build      # outputs dist/, served by the API in production
```

The app calls the API on the same origin (`/api`). Only if you host the
frontend separately from the API, set `VITE_API_URL` at build time
(e.g. `VITE_API_URL=https://your-api.onrender.com/api`) and add the
frontend's origin to the API's `CLIENT_ORIGIN`.

## End-to-end tests

```bash
npx playwright install chromium   # first time only
npm run e2e                       # or npm run e2e:headed to watch
```

The suite expects the API and the dev server to be running
(`E2E_BACKEND_URL`, default http://localhost:4000; `E2E_FRONTEND_URL`,
default http://localhost:5173). It seeds its own organisation and users
through the API, signing in with `ADMIN_EMAIL` / `ADMIN_PASSWORD` from the
backend `.env`, and removes them afterwards. Use a test database.

## Structure

```
src/
  api/          Fetch wrappers for each API area (client.js holds auth + base URL)
  components/   ui/ primitives, layout/ shells, tests/ editor + test-taking pieces
  context/      Auth session, theme and the multi-step "create test" draft
  hooks/        Shared data hooks (organisation lists)
  pages/        Routed screens, grouped by role: auth/, admin/, mentor/, student/,
                plus shared/ (attempt detail) and tests/ (create-test wizard)
  utils/        Browser fingerprint, function-signature templates, role home pages
e2e/            Playwright specs and seeding helpers
```
