-- 0008 — Security lockdown
--
-- The browser holds the anon key plus the user's JWT, so it can call the
-- Supabase REST API directly. Until now every user table had a FOR ALL policy
-- and GRANT ALL to anon/authenticated, which let a signed-in user skip the
-- checks in the Netlify functions (supplier tier limits, recipient
-- verification, input validation) by writing rows directly.
--
-- After this migration:
--   • authenticated users can only SELECT their own rows (the app's pages
--     only ever read these tables; all writes go through the functions,
--     which use the service role);
--   • anon (logged-out visitors) can't touch any table or function;
--   • new tables/functions are no longer exposed automatically;
--   • internal functions can only be called by the service role.

-- ─── 1. Read-only, owner-only policies ──────────────────────────────────────

DROP POLICY IF EXISTS "Users manage own profile"    ON public.user_profiles;
DROP POLICY IF EXISTS "Users see own scores"        ON public.scores;
DROP POLICY IF EXISTS "Users see own suppliers"     ON public.suppliers;
DROP POLICY IF EXISTS users_own_suppliers           ON public.suppliers;
DROP POLICY IF EXISTS users_own_scores              ON public.supplier_scores;
DROP POLICY IF EXISTS users_own_signals             ON public.supplier_signals;
DROP POLICY IF EXISTS users_own_alerts              ON public.alert_log;
DROP POLICY IF EXISTS user_owns_recipients          ON public.alert_recipients;
DROP POLICY IF EXISTS user_owns_email_preferences   ON public.email_preferences;

-- Re-runnable: drop the new names too.
DROP POLICY IF EXISTS user_reads_own_profile        ON public.user_profiles;
DROP POLICY IF EXISTS user_reads_own_legacy_scores  ON public.scores;
DROP POLICY IF EXISTS user_reads_own_suppliers      ON public.suppliers;
DROP POLICY IF EXISTS user_reads_own_scores         ON public.supplier_scores;
DROP POLICY IF EXISTS user_reads_own_signals        ON public.supplier_signals;
DROP POLICY IF EXISTS user_reads_own_alerts         ON public.alert_log;
DROP POLICY IF EXISTS user_reads_own_recipients     ON public.alert_recipients;
DROP POLICY IF EXISTS user_reads_own_email_prefs    ON public.email_preferences;

-- suppliers.user_id is text; the other user_id columns are uuid.
CREATE POLICY user_reads_own_suppliers ON public.suppliers
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid())::text);

CREATE POLICY user_reads_own_scores ON public.supplier_scores
  FOR SELECT TO authenticated
  USING (supplier_id IN (
    SELECT id FROM public.suppliers WHERE user_id = (SELECT auth.uid())::text
  ));

CREATE POLICY user_reads_own_signals ON public.supplier_signals
  FOR SELECT TO authenticated
  USING (score_id IN (
    SELECT ss.id
    FROM public.supplier_scores ss
    JOIN public.suppliers s ON s.id = ss.supplier_id
    WHERE s.user_id = (SELECT auth.uid())::text
  ));

CREATE POLICY user_reads_own_alerts ON public.alert_log
  FOR SELECT TO authenticated
  USING (supplier_id IN (
    SELECT id FROM public.suppliers WHERE user_id = (SELECT auth.uid())::text
  ));

CREATE POLICY user_reads_own_recipients ON public.alert_recipients
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE POLICY user_reads_own_email_prefs ON public.email_preferences
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE POLICY user_reads_own_profile ON public.user_profiles
  FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid()));

-- Legacy table, unused by the app; keep it readable by its owner only.
CREATE POLICY user_reads_own_legacy_scores ON public.scores
  FOR SELECT TO authenticated
  USING (supplier_id IN (
    SELECT id FROM public.suppliers WHERE user_id = (SELECT auth.uid())::text
  ));

-- user_subscriptions already has a SELECT-only policy (0001);
-- scan_jobs already has a SELECT-only policy (0006);
-- email_log has RLS on with no policies (0007).

-- ─── 2. Table and sequence privileges ───────────────────────────────────────

REVOKE ALL ON ALL TABLES    IN SCHEMA public FROM anon;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON ALL TABLES IN SCHEMA public FROM authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM authenticated;
-- SELECT stays for authenticated; the policies above filter it to own rows.

-- New objects are no longer granted to anon/authenticated automatically.
-- Future migrations must GRANT explicitly.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES    FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON FUNCTIONS FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

-- ─── 3. Internal functions: service role only ───────────────────────────────
-- Trigger functions keep working: EXECUTE is only checked when a trigger is
-- created, not each time it fires.

REVOKE ALL ON FUNCTION public.claim_scan_job()                         FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_new_user()                        FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_starter_subscription()            FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_default_alert_recipient()         FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_alert_recipients_on_email_change()  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.claim_scan_job() TO service_role;

-- Pin search_path on functions that didn't set it (Security Advisor lint).
ALTER FUNCTION public.handle_new_user()             SET search_path = public;
ALTER FUNCTION public.create_starter_subscription() SET search_path = public;
ALTER FUNCTION public.claim_scan_job()              SET search_path = public;

-- ─── 4. Slack webhooks: only hooks.slack.com ────────────────────────────────
-- The functions POST alert JSON to these URLs, so any other host would let a
-- user make our servers send requests wherever they like (SSRF).

UPDATE public.suppliers
SET    slack_webhook = NULL
WHERE  slack_webhook IS NOT NULL
  AND  slack_webhook !~ '^https://hooks\.slack\.com/services/[A-Za-z0-9/_-]+$';

DELETE FROM public.alert_recipients
WHERE  channel = 'slack'
  AND  destination !~ '^https://hooks\.slack\.com/services/[A-Za-z0-9/_-]+$';

ALTER TABLE public.suppliers DROP CONSTRAINT IF EXISTS suppliers_slack_webhook_host;
ALTER TABLE public.suppliers ADD CONSTRAINT suppliers_slack_webhook_host
  CHECK (slack_webhook IS NULL
         OR slack_webhook ~ '^https://hooks\.slack\.com/services/[A-Za-z0-9/_-]+$');

ALTER TABLE public.alert_recipients DROP CONSTRAINT IF EXISTS alert_recipients_slack_host;
ALTER TABLE public.alert_recipients ADD CONSTRAINT alert_recipients_slack_host
  CHECK (channel <> 'slack'
         OR destination ~ '^https://hooks\.slack\.com/services/[A-Za-z0-9/_-]+$');

-- ─── 5. Scan source (manual vs scheduled) ───────────────────────────────────
-- Lets score-supplier count a user's manual scans for the daily cap.

ALTER TABLE public.scan_jobs
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'manual';
ALTER TABLE public.scan_jobs DROP CONSTRAINT IF EXISTS scan_jobs_source_check;
ALTER TABLE public.scan_jobs ADD CONSTRAINT scan_jobs_source_check
  CHECK (source IN ('manual', 'scheduled'));

CREATE INDEX IF NOT EXISTS scan_jobs_user_source_idx
  ON public.scan_jobs (user_id, source, created_at DESC);

-- ─── 6. Rate limiting ───────────────────────────────────────────────────────
-- Fixed-window counters keyed by e.g. "u:<userId>:suppliers" or
-- "ip:<addr>:email-unsubscribe". Service role only.

CREATE TABLE IF NOT EXISTS public.rate_limits (
  key          text PRIMARY KEY,
  window_start timestamptz NOT NULL DEFAULT now(),
  count        integer     NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS rate_limits_window_idx ON public.rate_limits (window_start);

ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rate_limits FROM anon, authenticated;
GRANT  ALL ON public.rate_limits TO service_role;

-- Returns true while the caller is within p_max hits per p_window_seconds.
CREATE OR REPLACE FUNCTION public.hit_rate_limit(
  p_key text, p_window_seconds integer, p_max integer
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_count integer;
BEGIN
  INSERT INTO rate_limits AS r (key, window_start, count)
  VALUES (p_key, now(), 1)
  ON CONFLICT (key) DO UPDATE SET
    count = CASE
              WHEN r.window_start <= now() - make_interval(secs => p_window_seconds)
              THEN 1 ELSE r.count + 1 END,
    window_start = CASE
              WHEN r.window_start <= now() - make_interval(secs => p_window_seconds)
              THEN now() ELSE r.window_start END
  RETURNING count INTO v_count;

  RETURN v_count <= p_max;
END;
$$;

REVOKE ALL ON FUNCTION public.hit_rate_limit(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hit_rate_limit(text, integer, integer) TO service_role;
