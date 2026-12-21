# XRSpectre

Online coding-assessment platform: admins build tests (hand-written questions
or random draws from question pools), students take them in a proctored
in-browser editor, mentors review the students in their departments/batches.

| Folder | What it is |
|---|---|
| `apps/api` | Express 5 API, Prisma 7 + PostgreSQL, code-execution adapters |
| `apps/web` | React 19 + Vite single-page app |
| `render.yaml` | Render Blueprint (one web service + one PostgreSQL database) |
| `.github/workflows/ci.yml` | CI: web lint/build, API install + syntax check |

The repo root has convenience scripts (`npm run dev:api`, `dev:web`, `build`,
`lint`, `db:up`, `test:smoke`, `e2e`); each app also runs standalone with its
own `npm install`.

In production the API also serves the built frontend, so the whole app runs
as a single service on a single origin.

---

## Deploying to Render

1. Push this folder to a GitHub/GitLab repository (it must be the repo root,
   i.e. `render.yaml` at the top level).
2. Render dashboard → **New → Blueprint** → select the repository.
3. Fill in the prompted values:

   | Variable | Value |
   |---|---|
   | `ADMIN_PASSWORD` | Password for the admin account (≥ 12 chars). If left empty, a random one is generated and printed once in the deploy log. |
   | `ONLINE_COMPILER_API_KEY` | Free OnlineCompiler.io API key (100k runs/month, no card) — see *Code execution* below. Leave empty only for a guest-rate smoke test. |
   | `AI_API_KEY` | Only if you switch `AI_EVALUATION_PROVIDER` to `openai-compatible`. |

4. **Apply**. Each deploy builds the frontend, installs the API, runs
   `prisma migrate deploy`, creates/updates the admin account and starts the
   server. Health check: `GET /health`.
5. Sign in at `https://<your-service>.onrender.com` with `ADMIN_EMAIL`
   (default `admin@xrspectre.com`) and `ADMIN_PASSWORD`.

**Admin account.** Exactly one admin is created, from `ADMIN_EMAIL` /
`ADMIN_PASSWORD` / `ADMIN_NAME`. To rotate the password, change
`ADMIN_PASSWORD` in the Render dashboard and redeploy.

**Free plan notes.** Free web services sleep after ~15 minutes idle (the
first request then takes ~1 minute) and free PostgreSQL databases expire after
30 days. Use paid instances for real exams.

### Code execution

Render web services cannot run Docker or privileged sandboxes, so student code
runs on an external executor:

- **OnlineCompiler.io (default on Render)** — `EXECUTION_PROVIDER=onlinecompiler`.
  Hosted sandbox, no server to run: get a free API key at
  <https://api.onlinecompiler.io/compilers/api-keys/> (100,000 runs/month,
  4 concurrent, 60/minute, no credit card) and set `ONLINE_COMPILER_API_KEY`.
  Without a key the guest endpoint is used (20 runs/hour/IP) — fine for a
  smoke test, not an exam. When you outgrow the free concurrency, upgrade
  the plan or switch to self-hosted Judge0 below; no code change needed.
- **Judge0 CE** — `EXECUTION_PROVIDER=judge0`.
  - *Self-hosted:* run Judge0 on a Linux VM using the official release package
    (docker-compose + `judge0.conf`) from
    <https://github.com/judge0/judge0/releases>. Set `JUDGE0_URL` to it and, if
    you enable `AUTHN_TOKEN` in `judge0.conf`, the same value in
    `JUDGE0_AUTH_TOKEN`. Expose it only over HTTPS / a private network.
  - *Hosted (RapidAPI):* `JUDGE0_URL=https://judge0-ce.p.rapidapi.com` and
    `JUDGE0_RAPIDAPI_KEY=<key>`.
- **Piston** — `EXECUTION_PROVIDER=piston`, `PISTON_URL=<your instance>`
  (`PISTON_API_KEY` is sent as the `Authorization` header if set).
- **docker** — throw-away containers from `sandbox-runner/`; only for VM
  deployments where the API can reach a Docker daemon.
- **stub** — runs nothing and passes every test case; refused in production
  unless `ALLOW_STUB_EXECUTION=true` (demo only).

If the executor is unreachable the student gets a "try again" error — nothing
is recorded as a wrong answer.

### Subjective answers

`AI_EVALUATION_PROVIDER=stub` (the default) awards full marks to every
non-empty answer. For real grading set `AI_EVALUATION_PROVIDER=openai-compatible`
plus `AI_ENDPOINT`, `AI_MODEL` and `AI_API_KEY` (works with OpenAI and other
OpenAI-compatible APIs). If the AI call fails, the answer gets 0 points and is
flagged "needs review".

### Other settings

| Variable | Default | Purpose |
|---|---|---|
| `TRUST_PROXY` | `1` | Reverse proxies in front of the app |
| `ENFORCE_ATTEMPT_IP_LOCK` | `true` | Lock an attempt to the IP it started from (anti-cheat). Set `false` if students' IPs change mid-test (mobile/dual-stack networks). |
| `CLIENT_ORIGIN` | — | Only if the frontend is hosted on a different origin |
| `STATIC_DIR` | `apps/web/dist` | Built frontend location |
| `TZ` | `Asia/Kolkata` in `render.yaml` | Time zone for the dates printed in PDFs and spreadsheets. Hosting platforms default to UTC, so set it to where your users are. |
| `PISTON_MAX_RUN_TIMEOUT_MS` | `3000` | Longest run time sent to Piston; raise it together with the Piston server's `PISTON_RUN_TIMEOUT` |
| `AI_TIMEOUT_MS` | `60000` | Give up on a subjective-grading request after this long |
| `LOG_REQUESTS` | `true` in production | One log line per request, tagged with its request id |

---

## Local development

Requirements: Node.js ≥ 20.19 and a PostgreSQL database.

```bash
# 1. Database (or use any Postgres and set DATABASE_URL)
npm run db:up                     # postgres on localhost:5433

# 2. API  →  http://localhost:4000
cd apps/api
cp .env.example .env              # set JWT_SECRET and ADMIN_PASSWORD
npm install                       # also runs `prisma generate`
npx prisma migrate deploy
npm run seed                      # creates the admin account
npm run dev

# 3. Frontend  →  http://localhost:5173  (proxies /api to :4000)
cd ../web
npm install
npm run dev
```

For real code execution locally, build the sandbox image
(`docker compose build sandbox-runner`) and set `EXECUTION_PROVIDER=docker`,
or use `EXECUTION_PROVIDER=stub` while working on the UI.

To try the production layout locally: `npm run build` in the frontend, then
`npm start` in the backend and open <http://localhost:4000>.

## Tests

Both suites drive a running app and create (then delete) their own
institution, users and tests. Point them at a **separate database**, never
at production.

```bash
# API: ~170 checks across auth, the test lifecycle, exams and reports
cd apps/api
npm run test:smoke                # E2E_BASE_URL defaults to http://localhost:4000

# Browser: Playwright against the running API + Vite dev server
cd ../web
npx playwright install chromium   # first time only
npm run e2e                       # E2E_BACKEND_URL / E2E_FRONTEND_URL to override
```

Both read `ADMIN_EMAIL` / `ADMIN_PASSWORD` from the backend `.env` to sign
in as the seeded admin.
