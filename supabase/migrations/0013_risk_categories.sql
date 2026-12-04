-- 0013_risk_categories.sql — the new risk categories for supplier_signals.type.
--
-- Must match RISK_CATEGORY_KEYS in
-- supplypulse-frontend/netlify/functions/lib/risk-categories.js
-- (tests/risk-categories.test.ts reads this file to check).
-- Existing values (news, financial, legal, operational, leadership) stay valid.

ALTER TABLE public.supplier_signals DROP CONSTRAINT IF EXISTS supplier_signals_type_check;
ALTER TABLE public.supplier_signals ADD CONSTRAINT supplier_signals_type_check
  CHECK (type IN (
    'forced_labour', 'child_labour', 'wages_hours', 'health_safety', 'environment',
    'sanctions_trade', 'financial', 'operational', 'legal', 'leadership', 'news'
  ));
