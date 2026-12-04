# SupplyPulse

**Supplier risk intelligence** — AI-assisted scanning of news, filings, and financial signals that produces a **0–100 supplier health score**, trajectory charts, thresholds, and **email plus Slack** alerts. The product is a **Next.js** web app deployed on **Netlify** with **Supabase** (auth + data) and **Stripe** billing.

Demo / production deployments use the Netlify URL you configure per environment (see [Environment variables](#environment-variables)).

---

## Repository layout

| Path | Purpose |
|------|---------|
| [`supplypulse-frontend/`](supplypulse-frontend/) | Next.js 16 (App Router), React 19, Tailwind CSS |
| [`supplypulse-frontend/netlify/functions/`](supplypulse-frontend/netlify/functions/) | Serverless APIs: scoring agent, suppliers, Stripe, alerts, cron |
| [`netlify.toml`](netlify.toml) | Netlify build, plugin, `/api/*` → functions, scheduled scan |

The Netlify site is built with **`build.base = supplypulse-frontend`**; functions live under that directory per `netlify.toml`.

---

## Prerequisites

- **Node.js** 20+ recommended (aligned with [`package.json`](supplypulse-frontend/package.json) engines expectations)
- **npm** (or compatible client)
- **Supabase** project (URL + anon key for the app; service role key for functions)
- **Netlify CLI** (`npm i -g netlify-cli`) if you want serverless functions and redirects locally

Optional depending on features you enable:

- **OpenAI** API key — scoring pipeline
- **Tavily** and/or **Serper** — web search tooling for the agent
- **Stripe** — checkout, webhooks, plan mapping
- **Resend** — outbound alert emails

---

## Getting started

### 1. Install dependencies

From the repository root:

```bash
cd supplypulse-frontend
npm install
```

### 2. Environment variables

Create **`supplypulse-frontend/.env.local`** (never commit real secrets).

**Required for the Next.js app**

| Variable | Description |
|----------|-------------|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL (host only; no `/rest/v1` suffix). Alias: `NEXT_APP_SUPABASE_URL` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon (public) key. Alias: `NEXT_APP_SUPABASE_ANON_KEY` |
| `NEXT_PUBLIC_SITE_URL` | Public site origin with protocol (e.g. `https://your-site.netlify.app`). Used for auth email redirects |
| `NEXT_PUBLIC_API_URL` | Optional. If unset, browser calls **`/.netlify/functions/*`** on the same origin. Set this when the API lives on another host/path (must expose `/api/*` as routed in production) |
| `EMAIL_FROM` | Default sender for app emails (welcome, verification, digest, billing) |
| `EMAIL_TOKEN_SECRET` | ≥32-char secret that signs unsubscribe/verification links |
| `EMAIL_DAILY_BUDGET` | Daily send cap (default 100 = Resend free tier); digests pause near it |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Cloudflare Turnstile site key for the CAPTCHA on signup/login/password reset. Unset = no widget (local dev). Test key: `1x00000000000000000000AA`. The matching secret goes in Supabase → Auth → Bot and Abuse Protection |
| `NEXT_PUBLIC_PARTNERS_EMAIL` | Optional. Contact address on `/partners` and `/pricing` (default `support@supplypulse.online`) |
| `NEXT_PUBLIC_PARTNERS_WHATSAPP` | Optional. WhatsApp number (digits, international format) for the "WhatsApp us" button on `/partners`; unset hides it |
| `NEXT_PUBLIC_CSP_REPORT_ONLY` | Optional. `true` sends the Content-Security-Policy as report-only (for trying it on a deploy preview). Remove to enforce |

**Required for Netlify Functions** (local: `.env` in repo root **or** `netlify dev`/`netlify env`; production: Netlify UI)

| Variable | Description |
|----------|-------------|
| `SUPABASE_URL` | Same project URL as above |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role key (server only) |
| `APP_URL` | Site origin for CORS/checkout return URLs (`https://...`) |
| `URL` | Netlify provides this automatically; used by scheduled scans to call functions |
| `SCHEDULED_SECRET` | Shared secret header for invoking `score-supplier` from `scheduled-scan` |
| `RATE_LIMIT_DISABLED` | Never set in production. `1` skips the database rate limiter (unit tests only) |

**Billing (Stripe)**

| Variable | Description |
|----------|-------------|
| `STRIPE_SECRET_KEY` | Stripe secret key |
| `STRIPE_WEBHOOK_SECRET` | Signing secret for webhook function |
| `STRIPE_PRICE_PRO` / `STRIPE_PRICE_ENTERPRISE` | Price IDs mapped to tiers in `stripe-tiers.js` |
| `NEXT_PUBLIC_CHECKOUT_ENABLED` | `1` shows the upgrade buttons and turns `create-checkout` on. Leave unset until payments are live; until then plans are granted with `scripts/grant-plan.js` |

**AI and search**

| Variable | Description |
|----------|-------------|
| `LLM_PROVIDER` | `openai` (default) or `gemini` |
| `OPENAI_API_KEY` | Required when `LLM_PROVIDER=openai` |
| `GEMINI_API_KEY` | Required when `LLM_PROVIDER=gemini`. Models: `GEMINI_MODEL` / `GEMINI_MODEL_FAST` (optional) |
| `TAVILY_API_KEY` | Optional search provider |
| `SERPER_API_KEY` | Optional Google search |
| `OPENAI_MODEL_FAST` / `OPENAI_MODEL_SMART` | Optional. Extraction / scoring models (default `gpt-4o-mini` / `gpt-4o`). Run `node scripts/compare-models.js` before switching `OPENAI_MODEL_SMART` (e.g. to `gpt-5-mini`) |
| `OPENAI_REASONING_EFFORT` | Optional. For gpt-5 / o-series models (default `low`) |
| `TAVILY_SEARCH_DEPTH` | Optional. `basic` (default, 1 credit) or `advanced` (2 credits) |
| `TAVILY_USD_PER_CREDIT` / `SERPER_USD_PER_QUERY` | Optional. Search prices used for `scan_jobs.cost_usd` (defaults 0.008 / 0.001) |
| `SCAN_LIGHT_MODE` | Optional. `0` turns off daily light news checks and goes back to daily full scans for paid plans (rollback switch) |

**Watchlist screening**

| Variable | Description |
|----------|-------------|
| `WATCHLIST_ENABLE_UN` | Optional. `1` adds the UN Security Council Consolidated List. Off by default until its terms of reuse are confirmed |
| `WATCHLIST_URL_<LIST>_<FILE>` | Optional. Override a list download URL (e.g. `WATCHLIST_URL_UK_CSV`); see `lib/screening/sources.js` |

**Alerts**

| Variable | Description |
|----------|-------------|
| `RESEND_API_KEY` | Sends email alerts when set with `ALERT_TO_EMAIL` |
| `ALERT_FROM_EMAIL` / `ALERT_TO_EMAIL` | Resend sender and destination |

Email links use `APP_URL`, then Netlify's `URL`, then `NEXT_PUBLIC_SITE_URL` (see `netlify/functions/lib/email-layout.js`).

---

## Development

### UI only (fast iteration)

Runs Next.js on port **3000** and frees a stuck listener on Windows when needed (`scripts/dev.js`).

```bash
cd supplypulse-frontend
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

**Note:** With `NEXT_PUBLIC_API_URL` unset, the UI requests **`/.netlify/functions/*`**. Those routes are served by Netlify (or **`netlify dev`**), not by `next dev` alone — use Netlify CLI below for scoring, suppliers, Stripe, etc.

### Full stack (Next.js + serverless locally)

From the **repository root** (where [`netlify.toml`](netlify.toml) lives):

```bash
netlify dev
```

This wires the Next app from `supplypulse-frontend`, functions, environment, and redirects (including **`/api/*` → functions**).

---

## Scripts (`supplypulse-frontend`)

| Command | Description |
|---------|-------------|
| `npm run dev` | Next.js dev server (see above) |
| `npm run build` | Production build |
| `npm run start` | Start production server locally after `npm run build` |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript, no emit |
| `npm test` | Unit tests (vitest) |
| `npm run test:rls` | Row-level-security tests against a local Supabase (`npx supabase start`; needs `RLS_TEST_SUPABASE_URL`, `RLS_TEST_ANON_KEY`, `RLS_TEST_SERVICE_ROLE_KEY`) |
| `node scripts/check-bundle-secrets.js` | After a build: fails if a secret leaked into the browser bundle |

Founder scripts use the service-role key. Run them from the **repo root** with production env loaded, e.g. `netlify dev:exec --context production node supplypulse-frontend/scripts/weekly-metrics.js`:

| Script | Description |
|--------|-------------|
| `scripts/grant-plan.js <email> <teams\|business> <YYYY-MM-DD> [--invoice]` | Partner access (or a manually invoiced plan) until a date, inclusive. `--revoke` / `--show` too. The Stripe webhook never overwrites it |
| `scripts/weekly-metrics.js [--days N]` | Read-only Monday report (Markdown): targets, signups, activation, active users, scans, cost by plan, errors, email delivery, expiring grants, one row per partner |
| `scripts/launch-check.js` | Checks production settings (verified sender, email budget, checkout off, keys, Resend domain) and lists the manual checks |

---

## Deployment (Netlify)

1. Connect the Git repository to Netlify.
2. Ensure build settings match [`netlify.toml`](netlify.toml): **base directory** `supplypulse-frontend`, build command `npm run build`.
3. Set all required environment variables in the Netlify site (especially Supabase service role and AI/Stripe secrets).
4. **Apply database migrations before deploying** code that needs them (`npx supabase db push`, or paste each new file from `supabase/migrations/` into the SQL editor in order).
5. **Scheduled functions** (UTC; each schedule is in `netlify.toml` and in the function's `schedule(...)` call):

   | Function | Schedule | What it does |
   |----------|----------|--------------|
   | `scheduled-scan` | `0 6 * * *` | Queues the daily light checks and weekly full scores |
   | `scan-worker-cron` | `*/10 * * * *` | Re-kicks the scan worker for lost kicks and retries |
   | `send-digest` | `0 9-11 * * *` | Score digests (weekly on Mondays, daily for paid plans) |
   | `watchlist-cron` | `30 1 * * *` | Downloads the watchlists and re-screens every supplier |
   | `send-monthly-report` | `15 * 1-3 * *` | Saves last month's report per user and emails a link |
   | `send-onboarding-reminder` | `0 14 * * *` | One setup reminder to accounts 3–5 days old with setup unfinished |

---

## Architecture overview

- **Auth:** Supabase Auth with SSR via [`@supabase/ssr`](https://supabase.com/docs/guides/auth/server-side/nextjs); route protection and the per-request CSP nonce in [`supplypulse-frontend/src/proxy.ts`](supplypulse-frontend/src/proxy.ts).
- **Data:** PostgreSQL via Supabase. Signed-in users can only **read** their own rows (RLS, migration `0008`); every write goes through a serverless handler using the **service role** client, which enforces ownership, plan limits and input validation.
- **Security:** see [Security](#security) below.
- **Scoring:** `score-supplier` runs an agent loop (search tools + OpenAI), persists scores/signals, and can trigger **`sendAlert`** (Resend + per-supplier Slack webhook URL stored in DB).
- **Stripe:** Checkout, billing portal, and webhook handlers update subscription tier in Supabase.
- **Watchlist screening:** `watchlist-sync-background` downloads OFAC SDN and Consolidated, the DHS UFLPA Entity List and the UK Sanctions List (UN optional) and matches supplier names against them. Results are potential name matches that a person confirms or dismisses (`screening` function, `/screening` page).
- **Action log and reports:** `supplier_actions` is append-only (no UPDATE/DELETE even for the service role). `/reports` shows a monthly due-diligence report per month, saved as a snapshot in `monthly_reports`.

---

## Security

- **Database:** users can only read their own rows; anon has no table access; internal functions are service-role only (`supabase/migrations/0008_security_lockdown.sql`, tested by `tests/rls.test.js`).
- **API:** request bodies validated with zod (`lib/schemas.js`, 16 KB cap); generic 500s (`lib/http.js` `serverError`); per-user / per-IP rate limits (`lib/rate-limit.js`); CORS limited to `APP_URL`.
- **Cost controls:** manual scans — Free: first scan of a new supplier only; paid: daily caps (`MANUAL_SCAN_LIMITS` in `suppliers.js`). `forceRefresh` is scheduler-only.
- **Outbound requests:** Slack webhooks must be `https://hooks.slack.com/services/…` (API, DB constraint, and re-checked before sending).
- **Browser:** nonce-based CSP (`src/lib/csp.ts`), HSTS, frame blocking and other headers (`next.config.ts`, `netlify.toml`); Turnstile CAPTCHA on auth forms.
- **CI:** `npm audit`, bundle secret scan, RLS tests, gitleaks, CodeQL, Dependabot; ZAP baseline scan on demand (`.github/workflows/zap.yml`).
- Report vulnerabilities to the contact in [`/.well-known/security.txt`](supplypulse-frontend/public/.well-known/security.txt).

---

## License / product notice

Risk scores are **indicators only** — not financial, legal, or investment advice. Operators should disclose that appropriately in-product (see deployed marketing/legal copy).

---

## Further reading

- Frontend-specific shorthand: [`supplypulse-frontend/README.md`](supplypulse-frontend/README.md)
