-- 0016_action_log.sql — what users did about each finding (build plan S5).
--
-- Append-only, so it doubles as an audit trail: the app (service_role) may
-- INSERT and SELECT but not UPDATE or DELETE. Rows still go away with the
-- account (ON DELETE CASCADE from auth.users) and keep their history when a
-- supplier is deleted (supplier_id → NULL, supplier_name is a snapshot):
-- referential actions run as the table owner, not as service_role.
-- Written only through actions.js / screening.js.

CREATE TABLE IF NOT EXISTS public.supplier_actions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  supplier_id   uuid REFERENCES public.suppliers(id) ON DELETE SET NULL,
  supplier_name text NOT NULL,
  -- What the action is about: a risk signal, a watchlist match, or the
  -- supplier in general.
  subject_type  text NOT NULL CHECK (subject_type IN ('signal', 'screening_match', 'supplier')),
  subject_id    uuid,
  subject_label text,           -- e.g. the signal summary or matched list entry, as it was then
  action        text NOT NULL CHECK (action IN (
                  'reviewed', 'no_action', 'action_taken', 'escalated', 'resolved',
                  'match_confirmed', 'match_dismissed'
                )),
  note          text CHECK (char_length(note) <= 2000),
  actor_name    text NOT NULL CHECK (char_length(actor_name) BETWEEN 1 AND 100),
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (subject_type = 'supplier' OR subject_id IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS supplier_actions_supplier_idx ON public.supplier_actions (supplier_id, created_at DESC);
CREATE INDEX IF NOT EXISTS supplier_actions_user_idx     ON public.supplier_actions (user_id, created_at DESC);

ALTER TABLE public.supplier_actions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.supplier_actions FROM anon, authenticated;
REVOKE ALL ON public.supplier_actions FROM service_role;
GRANT SELECT, INSERT ON public.supplier_actions TO service_role;
