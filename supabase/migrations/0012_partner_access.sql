-- 0012_partner_access.sql — time-limited plan grants and CSV-import scans.
--
--   1. Plan grants on user_subscriptions: "Partner access: Teams until
--      15 April 2027", or a manually invoiced customer before Paddle exists.
--      They live in their own grant_* columns, which the Stripe webhook never
--      writes, so a Stripe event can't overwrite a grant. The effective plan
--      is the higher of the Stripe plan (when active) and the grant (while
--      grant_until >= today, UTC) — see netlify/functions/lib/plan.js.
--      Founders set grants with scripts/grant-plan.js (service role).
--   2. scan_jobs.source 'import': first scans queued by the CSV import, kept
--      apart from 'manual' so they don't use up the manual-scan cap.
--   3. enqueue_scan_jobs() accepts an optional source ('scheduled' | 'import').

-- ─── 1. Plan grants ─────────────────────────────────────────────────────────
-- authenticated keeps its table-level SELECT (own row via RLS, migration
-- 0001/0008), so the app can show the grant; it still can't write any column.

ALTER TABLE public.user_subscriptions
  ADD COLUMN IF NOT EXISTS grant_tier  text,
  ADD COLUMN IF NOT EXISTS grant_until date,
  ADD COLUMN IF NOT EXISTS grant_kind  text,
  ADD COLUMN IF NOT EXISTS granted_at  timestamptz;

ALTER TABLE public.user_subscriptions DROP CONSTRAINT IF EXISTS user_subscriptions_grant_tier_check;
ALTER TABLE public.user_subscriptions ADD CONSTRAINT user_subscriptions_grant_tier_check
  CHECK (grant_tier IS NULL OR grant_tier IN ('pro', 'enterprise'));

ALTER TABLE public.user_subscriptions DROP CONSTRAINT IF EXISTS user_subscriptions_grant_kind_check;
ALTER TABLE public.user_subscriptions ADD CONSTRAINT user_subscriptions_grant_kind_check
  CHECK (grant_kind IS NULL OR grant_kind IN ('partner', 'invoice'));

-- A grant is all three fields or none.
ALTER TABLE public.user_subscriptions DROP CONSTRAINT IF EXISTS user_subscriptions_grant_complete_check;
ALTER TABLE public.user_subscriptions ADD CONSTRAINT user_subscriptions_grant_complete_check
  CHECK ((grant_tier IS NULL) = (grant_until IS NULL)
     AND (grant_tier IS NULL) = (grant_kind  IS NULL));

CREATE INDEX IF NOT EXISTS user_subscriptions_grant_until_idx
  ON public.user_subscriptions (grant_until) WHERE grant_until IS NOT NULL;

-- ─── 2. 'import' scan source ────────────────────────────────────────────────

ALTER TABLE public.scan_jobs DROP CONSTRAINT IF EXISTS scan_jobs_source_check;
ALTER TABLE public.scan_jobs ADD CONSTRAINT scan_jobs_source_check
  CHECK (source IN ('manual', 'scheduled', 'import'));

-- ─── 3. enqueue_scan_jobs with an optional source ───────────────────────────
-- p_jobs: [{ "supplier_id": uuid, "user_id": uuid, "mode": "full"|"light",
--            "source"?: "scheduled"|"import" }]
-- 'manual' is never accepted here: manual jobs go through score-supplier.js,
-- which enforces the manual-scan cap. CREATE OR REPLACE resets function
-- settings, so search_path and grants are restated.

CREATE OR REPLACE FUNCTION public.enqueue_scan_jobs(p_jobs jsonb)
RETURNS integer
LANGUAGE sql SET search_path = public AS $$
  WITH ins AS (
    INSERT INTO scan_jobs (supplier_id, user_id, source, mode)
    SELECT j.supplier_id,
           j.user_id,
           CASE WHEN j.source = 'import' THEN 'import' ELSE 'scheduled' END,
           COALESCE(j.mode, 'full')
    FROM   jsonb_to_recordset(p_jobs) AS j(supplier_id uuid, user_id uuid, mode text, source text)
    WHERE  j.supplier_id IS NOT NULL AND j.user_id IS NOT NULL
    ON CONFLICT (supplier_id) WHERE status IN ('queued', 'running') DO NOTHING
    RETURNING 1
  )
  SELECT count(*)::integer FROM ins;
$$;

REVOKE ALL ON FUNCTION public.enqueue_scan_jobs(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_scan_jobs(jsonb) TO service_role;
