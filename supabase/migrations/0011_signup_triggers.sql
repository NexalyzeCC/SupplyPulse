-- 0011_signup_triggers.sql — make sure every account gets its profile and
-- Free subscription rows, and put the signup triggers under version control.
--
-- Found in production (Dec 2026): create_starter_subscription() existed but
-- no trigger called it, so new users got no user_subscriptions row. The app
-- treats a missing row as Free, but scheduled-scan skips users without one,
-- so those accounts never received their Monday scans. on_auth_user_created
-- (→ handle_new_user) existed in production only — no migration created it —
-- so local and CI databases didn't match.

-- ─── 1. Triggers on auth.users ──────────────────────────────────────────────
-- Re-creating on_auth_user_created is a no-op in production (same function)
-- and adds it where it was missing.

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

DROP TRIGGER IF EXISTS on_auth_user_created_subscription ON auth.users;
CREATE TRIGGER on_auth_user_created_subscription
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.create_starter_subscription();

-- create_starter_subscription() is SECURITY DEFINER and uses an unqualified
-- table name; 0008 pinned its search_path, restated here for safety.
ALTER FUNCTION public.create_starter_subscription() SET search_path = public;

-- ─── 2. Backfill accounts created while the trigger was missing ─────────────
-- status defaults to 'active', tier to 'starter'. Existing rows (including
-- paid subscriptions) are untouched.

INSERT INTO public.user_subscriptions (user_id, tier)
SELECT u.id, 'starter'
FROM   auth.users u
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO public.user_profiles (id)
SELECT u.id
FROM   auth.users u
ON CONFLICT (id) DO NOTHING;
