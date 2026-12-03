-- 0010_terms_consent.sql — record Terms / Privacy acceptance at signup.
--
-- The signup form requires a consent checkbox and sends the accepted
-- versions as user metadata. user_metadata is editable by the user later
-- (auth.updateUser), so the trigger copies the versions into user_profiles
-- with a server-side timestamp at the moment the account is created. Users
-- can't write user_profiles (SELECT-only since 0008).
--
-- Accounts created without the metadata (admin-created, or the bare API)
-- are still allowed; the Terms state that using the service means accepting
-- them.

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS terms_version     text,
  ADD COLUMN IF NOT EXISTS privacy_version   text,
  ADD COLUMN IF NOT EXISTS terms_accepted_at timestamptz;

-- CREATE OR REPLACE resets function settings, so restate search_path; keep
-- SECURITY DEFINER (it writes public.user_profiles from an auth trigger).
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_terms   text := NULLIF(left(NEW.raw_user_meta_data ->> 'terms_version', 40), '');
  v_privacy text := NULLIF(left(NEW.raw_user_meta_data ->> 'privacy_version', 40), '');
BEGIN
  INSERT INTO public.user_profiles (id, terms_version, privacy_version, terms_accepted_at)
  VALUES (
    NEW.id,
    v_terms,
    v_privacy,
    CASE WHEN v_terms IS NOT NULL THEN now() END
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
