/**
 * /.netlify/functions/delete-account
 *
 * DELETE — permanently deletes the authenticated user's account:
 *   1. cancels any active Stripe subscription (so they're never charged again)
 *   2. deletes their suppliers, then the auth user (other rows cascade)
 *   3. emails a confirmation to the address the account used
 *
 * Fails closed: if the subscription can't be canceled, nothing is deleted.
 */

const { createClient } = require("@supabase/supabase-js");
const { verifyUser } = require("./lib/auth");
const { HEADERS, preflight } = require("./lib/cors");
const { enforceRateLimit, LIMITS } = require("./lib/rate-limit");
const { stripe } = require("./lib/stripe-client");
const { sendEmail } = require("./lib/email");
const { accountDeletedEmail } = require("./lib/email-templates");
const { captureError } = require("./lib/sentry");

// Recognised by stripe-webhook.js so it doesn't send a "plan ended" email.
const ACCOUNT_DELETED_COMMENT = "account_deleted";

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false } },
);

function json(statusCode, body) {
  return {
    statusCode,
    headers: { ...HEADERS, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}

/** @returns {Promise<boolean>} whether a live subscription was canceled. */
async function cancelSubscription(userId) {
  const { data: sub, error } = await supabase
    .from("user_subscriptions")
    .select("stripe_subscription_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;

  const subscriptionId = sub?.stripe_subscription_id;
  if (!subscriptionId) return false;

  try {
    await stripe.subscriptions.cancel(subscriptionId, {
      cancellation_details: { comment: ACCOUNT_DELETED_COMMENT },
    });
    return true;
  } catch (err) {
    // Already canceled or gone in Stripe — nothing left to charge.
    if (err?.code === "resource_missing") return false;
    throw err;
  }
}

exports.handler = async (event) => {
  const pre = preflight(event);
  if (pre) return pre;

  if (event.httpMethod !== "DELETE") {
    return { statusCode: 405, headers: HEADERS, body: "Method Not Allowed" };
  }

  const { user, error: authError } = await verifyUser(event);
  if (!user) return json(401, { error: authError ?? "Unauthorized" });

  const limited = await enforceRateLimit(`u:${user.id}:delete-account`, LIMITS.deleteAccount);
  if (limited) return limited;

  const email = user.email;

  // 1. Stripe first — never delete an account that would keep being billed.
  let subscriptionCanceled = false;
  try {
    subscriptionCanceled = await cancelSubscription(user.id);
  } catch (err) {
    captureError(err, { fn: "delete-account", step: "cancelSubscription", userId: user.id });
    return json(502, {
      error: "We couldn't cancel your subscription, so nothing was deleted. Please try again or contact support.",
    });
  }

  // 2. Data, then the auth user (alert_recipients, email_preferences,
  //    user_subscriptions etc. cascade from auth.users).
  try {
    const { error: suppliersErr } = await supabase
      .from("suppliers")
      .delete()
      .eq("user_id", user.id);
    if (suppliersErr) throw suppliersErr;

    // scan_jobs no longer cascade from suppliers (0009 keeps job history for
    // usage caps and cost accounting), and user_id has no FK — delete them
    // explicitly so nothing of the account outlives it.
    const { error: jobsErr } = await supabase
      .from("scan_jobs")
      .delete()
      .eq("user_id", user.id);
    if (jobsErr) throw jobsErr;

    const { error: deleteErr } = await supabase.auth.admin.deleteUser(user.id);
    if (deleteErr) throw deleteErr;
  } catch (err) {
    captureError(err, { fn: "delete-account", step: "delete", userId: user.id });
    return json(500, { error: "Account deletion failed. Please try again." });
  }

  // 3. Confirmation (best effort — the account is already gone).
  if (email) {
    const { subject, html, text } = accountDeletedEmail({ subscriptionCanceled });
    await sendEmail({
      to: email,
      subject,
      html,
      text,
      kind: "account_deleted",
      userId: null, // the user row no longer exists
      dedupeKey: `account_deleted:${user.id}`,
    });
  }

  return json(200, { success: true });
};
