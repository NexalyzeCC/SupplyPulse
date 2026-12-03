-- 0009_scan_cost_controls.sql
--
--   1. scan_jobs history survives supplier deletion (closes the delete + re-add
--      loophole that reset manual-scan caps, and keeps cost_usd for margins).
--   2. 'canceled' status + scan mode/outcome columns (light daily checks vs
--      full weekly re-scores).
--   3. Deleting a supplier cancels its live jobs.
--   4. claim_scan_job() skips orphaned jobs.
--   5. suppliers.last_scored_at / last_checked_at, kept current by trigger.
--   6. enqueue_scan_jobs(): bulk enqueue that understands the partial unique
--      index. The old PostgREST upsert used ON CONFLICT (supplier_id), which
--      Postgres rejects (42P10) because the only unique index is partial — so
--      the daily scheduled enqueue failed every run.

-- ─── 1. Keep job history when a supplier is deleted ─────────────────────────

ALTER TABLE public.scan_jobs ALTER COLUMN supplier_id DROP NOT NULL;

DO $$
DECLARE
  fk text;
BEGIN
  FOR fk IN
    SELECT c.conname
    FROM   pg_constraint c
    JOIN   pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
    WHERE  c.conrelid = 'public.scan_jobs'::regclass
      AND  c.contype  = 'f'
      AND  a.attname  = 'supplier_id'
  LOOP
    EXECUTE format('ALTER TABLE public.scan_jobs DROP CONSTRAINT %I', fk);
  END LOOP;
END $$;

ALTER TABLE public.scan_jobs
  ADD CONSTRAINT scan_jobs_supplier_id_fkey
  FOREIGN KEY (supplier_id) REFERENCES public.suppliers(id) ON DELETE SET NULL;

-- ─── 2. Status, mode, outcome ───────────────────────────────────────────────

ALTER TABLE public.scan_jobs DROP CONSTRAINT IF EXISTS scan_jobs_status_check;
ALTER TABLE public.scan_jobs ADD CONSTRAINT scan_jobs_status_check
  CHECK (status IN ('queued', 'running', 'done', 'failed', 'canceled'));

ALTER TABLE public.scan_jobs ADD COLUMN IF NOT EXISTS mode text NOT NULL DEFAULT 'full';
ALTER TABLE public.scan_jobs DROP CONSTRAINT IF EXISTS scan_jobs_mode_check;
ALTER TABLE public.scan_jobs ADD CONSTRAINT scan_jobs_mode_check
  CHECK (mode IN ('full', 'light'));

-- scored  = a new supplier_scores row was written
-- checked = light check found nothing material; no score written
-- skipped = already scored/checked today
ALTER TABLE public.scan_jobs ADD COLUMN IF NOT EXISTS outcome text;
ALTER TABLE public.scan_jobs DROP CONSTRAINT IF EXISTS scan_jobs_outcome_check;
ALTER TABLE public.scan_jobs ADD CONSTRAINT scan_jobs_outcome_check
  CHECK (outcome IS NULL OR outcome IN ('scored', 'checked', 'skipped'));

-- ─── 3. Cancel live jobs when their supplier is deleted ─────────────────────
-- BEFORE DELETE runs before the FK's SET NULL action, so OLD.id still matches.

CREATE OR REPLACE FUNCTION public.cancel_scan_jobs_for_supplier()
RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  UPDATE scan_jobs
  SET    status = 'canceled', finished_at = now(), error = 'supplier_deleted'
  WHERE  supplier_id = OLD.id
    AND  status IN ('queued', 'running');
  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_scan_jobs_for_supplier() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS suppliers_cancel_scan_jobs ON public.suppliers;
CREATE TRIGGER suppliers_cancel_scan_jobs
  BEFORE DELETE ON public.suppliers
  FOR EACH ROW EXECUTE FUNCTION public.cancel_scan_jobs_for_supplier();

-- ─── 4. claim_scan_job: never hand out an orphaned job ──────────────────────
-- CREATE OR REPLACE resets function settings, so restate search_path.

CREATE OR REPLACE FUNCTION public.claim_scan_job()
RETURNS SETOF scan_jobs
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  RETURN QUERY
  UPDATE scan_jobs
  SET    status = 'running', started_at = now(), attempts = attempts + 1
  WHERE  id = (
    SELECT id FROM scan_jobs
    WHERE  status = 'queued'
      AND  scheduled_for <= now()
      AND  supplier_id IS NOT NULL
    ORDER  BY scheduled_for
    FOR UPDATE SKIP LOCKED
    LIMIT  1
  )
  RETURNING *;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_scan_job() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_scan_job() TO service_role;

-- ─── 5. Supplier scan timestamps ────────────────────────────────────────────
-- authenticated already has table-level SELECT on suppliers (own rows via
-- RLS), so the new columns are readable without a new grant.

ALTER TABLE public.suppliers
  ADD COLUMN IF NOT EXISTS last_scored_at  timestamptz,
  ADD COLUMN IF NOT EXISTS last_checked_at timestamptz;

UPDATE public.suppliers s
SET    last_scored_at  = m.at,
       last_checked_at = m.at
FROM  (SELECT supplier_id, max(created_at) AS at
       FROM   public.supplier_scores
       GROUP  BY supplier_id) m
WHERE  m.supplier_id = s.id;

CREATE OR REPLACE FUNCTION public.touch_supplier_on_score()
RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  UPDATE suppliers
  SET    last_scored_at  = NEW.created_at,
         last_checked_at = GREATEST(COALESCE(last_checked_at, NEW.created_at), NEW.created_at)
  WHERE  id = NEW.supplier_id;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.touch_supplier_on_score() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS supplier_scores_touch_supplier ON public.supplier_scores;
CREATE TRIGGER supplier_scores_touch_supplier
  AFTER INSERT ON public.supplier_scores
  FOR EACH ROW EXECUTE FUNCTION public.touch_supplier_on_score();

-- ─── 6. Bulk enqueue that respects the one-live-job-per-supplier index ──────
-- p_jobs: [{ "supplier_id": uuid, "user_id": uuid, "mode": "full"|"light" }]
-- Returns how many jobs were actually inserted (duplicates are skipped).

CREATE OR REPLACE FUNCTION public.enqueue_scan_jobs(p_jobs jsonb)
RETURNS integer
LANGUAGE sql SET search_path = public AS $$
  WITH ins AS (
    INSERT INTO scan_jobs (supplier_id, user_id, source, mode)
    SELECT j.supplier_id, j.user_id, 'scheduled', COALESCE(j.mode, 'full')
    FROM   jsonb_to_recordset(p_jobs) AS j(supplier_id uuid, user_id uuid, mode text)
    WHERE  j.supplier_id IS NOT NULL AND j.user_id IS NOT NULL
    ON CONFLICT (supplier_id) WHERE status IN ('queued', 'running') DO NOTHING
    RETURNING 1
  )
  SELECT count(*)::integer FROM ins;
$$;

REVOKE ALL ON FUNCTION public.enqueue_scan_jobs(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_scan_jobs(jsonb) TO service_role;
