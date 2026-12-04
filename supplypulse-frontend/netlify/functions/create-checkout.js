/**
 * POST /.netlify/functions/create-checkout   { plan: "pro" | "enterprise" }
 *
 * Starts a Stripe Checkout session for the authenticated user. Users who
 * already have an active subscription are sent to the billing portal instead
 * (409) so they can't end up paying for two subscriptions.
 *
 * Off unless NEXT_PUBLIC_CHECKOUT_ENABLED=1 (the same variable hides the
 * upgrade buttons in the UI): until payments move to Paddle, upgrades go
 * through partner access or manual invoices (scripts/grant-plan.js).
 */

const { z } = require("zod");
const { verifyUser } = require("./lib/auth");
const { stripe } = require("./lib/stripe-client");
const { preflight } = require("./lib/cors");
const { json, methodNotAllowed, parseJsonBody, serverError } = require("./lib/http");
const { enforceRateLimit, LIMITS } = require("./lib/rate-limit");
const { createClient } = require("@supabase/supabase-js");

const PLAN_PRICES = {
  pro: "STRIPE_PRICE_PRO",
  enterprise: "STRIPE_PRICE_ENTERPRISE",
};

const CheckoutBody = z.object({
  plan: z.enum(["pro", "enterprise"], { error: 'must be "pro" or "enterprise"' }),
});

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

function checkoutEnabled() {
  return process.env.NEXT_PUBLIC_CHECKOUT_ENABLED === "1";
}

/** True when the row describes a live, paid Stripe subscription. */
function hasActiveSubscription(row) {
  return Boolean(row?.stripe_subscription_id) &&
    ["active", "trialing", "past_due"].includes(row?.status);
}

async function getOrCreateStripeCustomer(user, row) {
  if (row?.stripe_customer_id) return row.stripe_customer_id;

  const customer = await stripe.customers.create({
    email: user.email,
    metadata: { user_id: user.id },
  });

  const { error: upsertError } = await supabase
    .from("user_subscriptions")
    .upsert(
      { user_id: user.id, stripe_customer_id: customer.id },
      { onConflict: "user_id" }
    );

  if (upsertError) throw upsertError;
  return customer.id;
}

exports.handler = async (event) => {
  const pre = preflight(event);
  if (pre) return pre;

  if (event.httpMethod !== "POST") return methodNotAllowed();

  const { user, error: authError } = await verifyUser(event);
  if (!user) return json(401, { error: authError ?? "Unauthorized" });

  const limited = await enforceRateLimit(`u:${user.id}:create-checkout`, LIMITS.billing);
  if (limited) return limited;

  if (!checkoutEnabled()) {
    return json(503, { error: "Online checkout isn't available yet. Contact us to upgrade." });
  }

  const parsed = parseJsonBody(event, CheckoutBody);
  if (parsed.response) return parsed.response;
  const { plan } = parsed.data;

  const priceId = process.env[PLAN_PRICES[plan]];
  const appUrl = process.env.APP_URL?.replace(/\/$/, "");
  if (!priceId || !appUrl) {
    console.error("[create-checkout] STRIPE_PRICE_* or APP_URL is not configured");
    return json(500, { error: "Checkout is not available right now." });
  }

  try {
    const { data: row, error: fetchError } = await supabase
      .from("user_subscriptions")
      .select("stripe_customer_id, stripe_subscription_id, status")
      .eq("user_id", user.id)
      .maybeSingle();
    if (fetchError) throw fetchError;

    if (hasActiveSubscription(row)) {
      return json(409, {
        error: "You already have a subscription. Use “Manage billing” to change your plan.",
      });
    }

    const customerId = await getOrCreateStripeCustomer(user, row);

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      client_reference_id: user.id,
      metadata: { user_id: user.id },
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${appUrl}/profile?upgraded=1`,
      cancel_url: `${appUrl}/profile?canceled=1`,
    });

    return json(200, { url: session.url });
  } catch (err) {
    return serverError(err, { fn: "create-checkout", userId: user.id });
  }
};

exports.hasActiveSubscription = hasActiveSubscription;
exports.checkoutEnabled = checkoutEnabled;
