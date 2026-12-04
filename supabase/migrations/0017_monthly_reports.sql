-- 0017_monthly_reports.sql — monthly due-diligence report snapshots and the
-- two new email kinds (build plan S6/S7).
--
--   1. monthly_reports: the report for a finished month is computed once on
--      the 1st (send-monthly-report.js) and saved, so what a customer printed
--      or forwarded stays the same later even as data changes. Service-only;
--      read through report.js.
--   2. email_log.kind gains 'monthly_report' and 'onboarding_reminder'
--      (KINDS in netlify/functions/lib/email.js must match).
--   3. email_preferences.monthly_report: the report email can be turned off
--      (profile page or the signed unsubscribe link in the email).

CREATE TABLE IF NOT EXISTS public.monthly_reports (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  month        date NOT NULL CHECK (extract(day FROM month) = 1),
  data         jsonb NOT NULL,
  generated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, month)
);

ALTER TABLE public.monthly_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.monthly_reports FROM anon, authenticated;
GRANT ALL ON public.monthly_reports TO service_role;

ALTER TABLE public.email_log DROP CONSTRAINT IF EXISTS email_log_kind_check;
ALTER TABLE public.email_log ADD CONSTRAINT email_log_kind_check
  CHECK (kind IN (
    'alert', 'recipient_verify', 'welcome', 'digest', 'plan_changed', 'account_deleted',
    'monthly_report', 'onboarding_reminder'
  ));

ALTER TABLE public.email_preferences
  ADD COLUMN IF NOT EXISTS monthly_report boolean NOT NULL DEFAULT true;
