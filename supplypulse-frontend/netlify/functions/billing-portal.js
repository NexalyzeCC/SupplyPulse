/**
 * POST /.netlify/functions/billing-portal
 *
 * Returns a Stripe Billing Portal URL for the authenticated user's customer.
 */

const { verifyUser } = require("./lib/auth");
const { stripe } = require("./lib/stripe-client");
const { preflight } = require("./lib/cors");
const { json, methodNotAllowed, serverError } = require("./lib/http");
const { enforceRateLimit, LIMITS } = require("./lib/rate-limit");
const { createClient } = require("@supabase/supabase-js");

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

exports.handler = async (event) => {
  const pre = preflight(event);
  if (pre) return pre;

  if (event.httpMethod !== "POST") return methodNotAllowed();

  const { user, error: authError } = await verifyUser(event);
  if (!user) return json(401, { error: authError ?? "Unauthorized" });

  const limited = await enforceRateLimit(`u:${user.id}:billing-portal`, LIMITS.billing);
  if (limited) return limited;

  const appUrl = process.env.APP_URL?.replace(/\/$/, "");
  if (!appUrl) {
    console.error("[billing-portal] APP_URL is not configured");
    return json(500, { error: "Billing is not available right now." });
  }

  try {
    const { data: sub, error: fetchError } = await supabase
      .from("user_subscriptions")
      .select("stripe_customer_id")
      .eq("user_id", user.id)
      .maybeSingle();
    if (fetchError) throw fetchError;

    if (!sub?.stripe_customer_id) {
      return json(404, { error: "No billing account found. Subscribe to a plan first." });
    }

    const session = await stripe.billingPortal.sessions.create({
      customer: sub.stripe_customer_id,
      return_url: `${appUrl}/profile`,
    });

    return json(200, { url: session.url });
  } catch (err) {
    return serverError(err, { fn: "billing-portal", userId: user.id });
  }
};
