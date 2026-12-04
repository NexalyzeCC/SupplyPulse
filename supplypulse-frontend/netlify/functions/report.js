/**
 * /.netlify/functions/report — monthly due-diligence report.
 *
 * GET                  the months available: { months: [{ month, label, saved, partial }] }
 *                      (the last 12, back to the month of the first supplier).
 * GET ?month=YYYY-MM   that month's report. A finished month is served from
 *                      its saved snapshot (monthly_reports, migration 0017),
 *                      or computed and saved on first view, so a printed
 *                      report stays the same later. The current month is
 *                      computed live ("partial": true) and not saved.
 *
 * Auth: Bearer token. monthly_reports is service-only; scoping happens here.
 */

const { createClient } = require("@supabase/supabase-js");
const { verifyUser } = require("./lib/auth");
const { preflight } = require("./lib/cors");
const { json, methodNotAllowed, serverError } = require("./lib/http");
const { enforceRateLimit, LIMITS } = require("./lib/rate-limit");
const {
  isMonthKey,
  monthKey,
  monthLabel,
  currentMonthKey,
  recentMonths,
  generateReport,
  saveSnapshot,
  loadSnapshot,
} = require("./lib/report");

const MAX_MONTHS = 12;

function getServiceClient() {
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
}

/**
 * Months to offer, newest first: the last MAX_MONTHS, not before the month
 * of the user's first supplier, plus any older saved snapshot.
 */
function availableMonths({ now, firstSupplierAt, savedMonths }) {
  const first = firstSupplierAt ? monthKey(new Date(firstSupplierAt)) : currentMonthKey(now);
  const saved = new Set(savedMonths);
  const keys = new Set(recentMonths(MAX_MONTHS, now).filter((m) => m >= first));
  for (const m of saved) keys.add(m);
  const current = currentMonthKey(now);
  return [...keys]
    .sort()
    .reverse()
    .map((month) => ({ month, label: monthLabel(month), saved: saved.has(month), partial: month === current }));
}

exports.handler = async (event) => {
  const pre = preflight(event);
  if (pre) return pre;
  if (event.httpMethod !== "GET") return methodNotAllowed();

  const { user, error: authError } = await verifyUser(event);
  if (!user) return json(401, { error: authError ?? "Unauthorized" });

  const limited = await enforceRateLimit(`u:${user.id}:report`, LIMITS.default);
  if (limited) return limited;

  const supabase = getServiceClient();
  const now = new Date();
  const month = event.queryStringParameters?.month;

  try {
    if (month === undefined) {
      const [{ data: first, error: fErr }, { data: saved, error: sErr }] = await Promise.all([
        supabase.from("suppliers").select("created_at").eq("user_id", user.id)
          .order("created_at", { ascending: true }).limit(1).maybeSingle(),
        supabase.from("monthly_reports").select("month").eq("user_id", user.id),
      ]);
      if (fErr) throw fErr;
      if (sErr) throw sErr;
      return json(200, {
        months: availableMonths({
          now,
          firstSupplierAt: first?.created_at ?? null,
          savedMonths: (saved ?? []).map((r) => String(r.month).slice(0, 7)),
        }),
      });
    }

    if (!isMonthKey(month)) return json(400, { error: "month must look like 2026-11" });
    const current = currentMonthKey(now);
    if (month > current) return json(400, { error: "That month hasn't started yet" });

    if (month === current) {
      return json(200, { report: await generateReport(supabase, user.id, month, now) });
    }

    const saved = await loadSnapshot(supabase, user.id, month);
    if (saved) return json(200, { report: saved });

    const report = await generateReport(supabase, user.id, month, now);
    await saveSnapshot(supabase, user.id, month, report);
    return json(200, { report });
  } catch (err) {
    return serverError(err, { fn: "report", userId: user.id });
  }
};

exports.availableMonths = availableMonths;
