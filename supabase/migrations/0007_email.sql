-- 0007_email.sql — email foundation
--   1. alert recipient verification
--   2. keep alert recipients in sync when a user changes their sign-in email
--   3. per-user email preferences (digest)
--   4. email_log: every app-sent email (dedupe, daily budget, debugging)

-- ─── 1. Alert recipient verification ─────────────────────────────────────────

ALTER TABLE alert_recipients
  ADD COLUMN IF NOT EXISTS verified_at       timestamptz,
  ADD COLUMN IF NOT EXISTS verify_token_hash text,        -- sha256 of the emailed token, never the token itself
  ADD COLUMN IF NOT EXISTS verify_sent_at    timestamptz; -- throttles "resend verification"

-- Backfill: Slack webhooks need no verification, and the account email was
-- already confirmed at signup. Other existing email rows stay unverified and
-- must be confirmed before they receive alerts again.
UPDATE alert_recipients r
SET    verified_at = now()
WHERE  r.verified_at IS NULL
  AND (
        r.channel = 'slack'
     OR EXISTS (
          SELECT 1 FROM auth.users u
          WHERE  u.id = r.user_id
            AND  lower(u.email) = lower(r.destination)
        )
  );

-- The auto-created default recipient is the account email → verified.
CREATE OR REPLACE FUNCTION public.create_default_alert_recipient()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.email IS NOT NULL THEN
    INSERT INTO public.alert_recipients (user_id, supplier_id, channel, destination, verified_at)
    VALUES (NEW.id, NULL, 'email', NEW.email, now())
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

-- ─── 2. Sync recipients on sign-in email change ──────────────────────────────

CREATE OR REPLACE FUNCTION public.sync_alert_recipients_on_email_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.email IS NULL OR OLD.email IS NULL
     OR lower(NEW.email) = lower(OLD.email) THEN
    RETURN NEW;
  END IF;

  BEGIN
    -- Where the new address is already configured in the same scope, drop the
    -- old-address row instead of renaming it (would violate the unique index).
    DELETE FROM public.alert_recipients o
    WHERE  o.user_id = NEW.id
      AND  o.channel = 'email'
      AND  lower(o.destination) = lower(OLD.email)
      AND  EXISTS (
             SELECT 1 FROM public.alert_recipients n
             WHERE  n.user_id = NEW.id
               AND  n.channel = 'email'
               AND  n.destination = NEW.email
               AND  n.supplier_id IS NOT DISTINCT FROM o.supplier_id
           );

    UPDATE public.alert_recipients
    SET    destination       = NEW.email,
           verified_at       = now(),   -- both addresses were confirmed by Supabase Auth
           verify_token_hash = NULL
    WHERE  user_id = NEW.id
      AND  channel = 'email'
      AND  lower(destination) = lower(OLD.email);

    -- A pre-existing row for the new address is now proven too.
    UPDATE public.alert_recipients
    SET    verified_at = coalesce(verified_at, now()),
           verify_token_hash = NULL
    WHERE  user_id = NEW.id
      AND  channel = 'email'
      AND  destination = NEW.email;
  EXCEPTION WHEN OTHERS THEN
    -- Never block an auth.users update because of alert bookkeeping.
    RAISE WARNING 'sync_alert_recipients_on_email_change failed for %: %', NEW.id, SQLERRM;
  END;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_email_changed ON auth.users;
CREATE TRIGGER on_auth_user_email_changed
  AFTER UPDATE OF email ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.sync_alert_recipients_on_email_change();

-- ─── 3. Email preferences ────────────────────────────────────────────────────

-- No row = defaults (weekly digest). Rows are upserted by the
-- email-preferences endpoint and the unsubscribe link.
CREATE TABLE IF NOT EXISTS email_preferences (
  user_id    uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  digest     text NOT NULL DEFAULT 'weekly'
             CHECK (digest IN ('off', 'daily', 'weekly')),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE email_preferences ENABLE ROW LEVEL SECURITY;
CREATE POLICY user_owns_email_preferences ON email_preferences
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- ─── 4. Email log ────────────────────────────────────────────────────────────

-- Written only by functions (service role). Lifecycle per send:
--   insert 'pending' (claims dedupe_key) → Resend call → 'sent' | 'failed'.
-- Failed rows release their dedupe_key so the send can be retried.
CREATE TABLE IF NOT EXISTS email_log (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  kind       text NOT NULL CHECK (kind IN (
               'alert', 'recipient_verify', 'welcome',
               'digest', 'plan_changed', 'account_deleted'
             )),
  to_email   text NOT NULL,
  dedupe_key text,
  status     text NOT NULL DEFAULT 'pending'
             CHECK (status IN ('pending', 'sent', 'failed', 'skipped')),
  resend_id  text,
  error      text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS email_log_dedupe_idx
  ON email_log (dedupe_key)
  WHERE dedupe_key IS NOT NULL AND status <> 'failed';

-- Daily budget guard counts today's rows.
CREATE INDEX IF NOT EXISTS email_log_created_idx ON email_log (created_at);
CREATE INDEX IF NOT EXISTS email_log_user_idx    ON email_log (user_id, kind, created_at DESC);

-- RLS on with no policies: invisible to anon/authenticated, service role only.
ALTER TABLE email_log ENABLE ROW LEVEL SECURITY;