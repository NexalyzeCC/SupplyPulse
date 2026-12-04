-- 0015_watchlist_screening.sql — nightly screening of suppliers against free
-- government watchlists (OFAC SDN + consolidated, UFLPA Entity List, UK
-- Sanctions List; UN opt-in). See netlify/functions/lib/screening/.
--
-- Every match is a POTENTIAL NAME MATCH, NOT A DETERMINATION: it stays
-- 'pending' until a person confirms or dismisses it (screening.js), and the
-- decision is recorded in the action log (migration 0016).
--
-- All three tables are service-only (no grants to anon/authenticated, RLS on
-- with no policies); the app reads them through functions that scope by user.

-- ─── 1. Lists ───────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.watchlist_lists (
  id              text PRIMARY KEY,
  name            text NOT NULL,
  publisher       text NOT NULL,
  source_url      text NOT NULL,
  entry_count     integer NOT NULL DEFAULT 0,
  content_hash    text,
  last_synced_at  timestamptz,  -- last successful refresh (data is this fresh)
  last_attempt_at timestamptz,
  last_error      text          -- why the last attempt was refused or failed
);

-- ─── 2. Entries (entities only) ─────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.watchlist_entries (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  list_id     text NOT NULL REFERENCES public.watchlist_lists(id) ON DELETE CASCADE,
  external_id text NOT NULL,
  name        text NOT NULL,
  aliases     text[] NOT NULL DEFAULT '{}',
  entity_type text,
  programs    text[] NOT NULL DEFAULT '{}',
  countries   text[] NOT NULL DEFAULT '{}',
  remarks     text,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (list_id, external_id)
);

-- ─── 3. Matches ─────────────────────────────────────────────────────────────
-- Entry details are copied in, so a match stays readable after the entry is
-- delisted. Re-screening updates score/last_seen_at but never the status or
-- review fields; pending matches that no longer match are deleted, reviewed
-- ones are kept as history.

CREATE TABLE IF NOT EXISTS public.screening_matches (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id       uuid NOT NULL REFERENCES public.suppliers(id) ON DELETE CASCADE,
  user_id           uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  list_id           text NOT NULL REFERENCES public.watchlist_lists(id) ON DELETE CASCADE,
  entry_external_id text NOT NULL,
  entry_name        text NOT NULL,
  matched_name      text NOT NULL,
  entry_programs    text[] NOT NULL DEFAULT '{}',
  entry_countries   text[] NOT NULL DEFAULT '{}',
  score             numeric(4,3) NOT NULL CHECK (score > 0 AND score <= 1),
  status            text NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'confirmed', 'dismissed')),
  first_seen_at     timestamptz NOT NULL DEFAULT now(),
  last_seen_at      timestamptz NOT NULL DEFAULT now(),
  reviewed_at       timestamptz,
  reviewed_by       text,
  review_note       text,
  UNIQUE (supplier_id, list_id, entry_external_id)
);

CREATE INDEX IF NOT EXISTS screening_matches_user_status_idx
  ON public.screening_matches (user_id, status, last_seen_at DESC);

ALTER TABLE public.suppliers ADD COLUMN IF NOT EXISTS last_screened_at timestamptz;

-- ─── 4. Lock down ───────────────────────────────────────────────────────────

ALTER TABLE public.watchlist_lists   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.watchlist_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.screening_matches ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.watchlist_lists, public.watchlist_entries, public.screening_matches
  FROM anon, authenticated;
GRANT ALL ON public.watchlist_lists, public.watchlist_entries, public.screening_matches
  TO service_role;

-- ─── 5. Known lists ─────────────────────────────────────────────────────────
-- Must match LISTS in netlify/functions/lib/screening/sources.js.

INSERT INTO public.watchlist_lists (id, name, publisher, source_url) VALUES
  ('ofac_sdn',  'OFAC Specially Designated Nationals (SDN) List', 'US Treasury, Office of Foreign Assets Control',
   'https://sanctionslist.ofac.treas.gov/Home/SdnList'),
  ('ofac_cons', 'OFAC Consolidated (non-SDN) Sanctions List',     'US Treasury, Office of Foreign Assets Control',
   'https://sanctionslist.ofac.treas.gov/Home/ConsolidatedList'),
  ('uflpa',     'UFLPA Entity List',                              'US Department of Homeland Security',
   'https://www.dhs.gov/uflpa-entity-list'),
  ('uk',        'UK Sanctions List',                              'UK Foreign, Commonwealth & Development Office',
   'https://www.gov.uk/government/publications/the-uk-sanctions-list'),
  ('un',        'UN Security Council Consolidated List',          'United Nations Security Council',
   'https://main.un.org/securitycouncil/en/content/un-sc-consolidated-list')
ON CONFLICT (id) DO NOTHING;
