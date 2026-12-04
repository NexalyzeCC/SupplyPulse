-- 0014_supplier_coverage.sql — per-supplier source coverage for the
-- "Good / Limited / Low (few public sources)" label.
--
-- supplier_coverage(p_days) returns, for each supplier the caller can see,
-- how many signals and how many distinct source sites (host, "www." dropped)
-- the last p_days produced. SECURITY INVOKER: it runs under the caller's RLS,
-- so a signed-in user only ever gets their own suppliers (migration 0008
-- policies on suppliers / supplier_signals). The thresholds that turn these
-- counts into a label live in src/lib/coverage.ts.

CREATE OR REPLACE FUNCTION public.supplier_coverage(p_days integer DEFAULT 90)
RETURNS TABLE (supplier_id uuid, signals integer, sources integer)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT s.id,
         count(sig.id)::integer,
         count(DISTINCT lower(regexp_replace(
           substring(sig.source_url FROM '^https?://([^/:?#]+)'), '^www\.', '')))::integer
  FROM   suppliers s
  LEFT   JOIN supplier_signals sig
         ON  sig.supplier_id = s.id
         AND sig.created_at >= now() - make_interval(days => GREATEST(1, LEAST(p_days, 365)))
  GROUP  BY s.id;
$$;

REVOKE ALL ON FUNCTION public.supplier_coverage(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.supplier_coverage(integer) TO authenticated, service_role;
