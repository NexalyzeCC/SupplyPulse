const { stripe } = require("./lib/stripe-client");
const { tierFromSubscription } = require("./stripe-tiers");
const { createClient } = require("@supabase/supabase-js");
const { captureError } = require("./lib/sentry");
const { sendEmail } = require("./lib/email");
const { planChangedEmail, planChangeDirection } = require("./lib/email-templates");
const { TIER_LIMITS } = require("./suppliers");
const { loadPlan } = require("./lib/plan");

// Set on subscriptions canceled by delete-account.js — no plan email for those.
const ACCOUNT_DELETED_COMMENT = "account_deleted";

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

function periodEndIso(subscription) {
  if (!subscription?.current_period_end) return null;
  return new Date(subscription.current_period_end * 1000).toISOString();
}

async function syncUserProfileTier(userId, tier) {
  if (!tier) return;
  await supabase.from("user_profiles").update({ tier }).eq("id", userId);
}

/** @returns {Promise<boolean>} false when the user no longer exists. */
async function upsertUserSubscription(userId, fields) {
  const { error } = await supabase
    .from("user_subscriptions")
    .upsert({ user_id: userId, ...fields }, { onConflict: "user_id" });

  if (error?.code === "23503") {
    // FK violation: the auth user was deleted. Ack the event so Stripe stops retrying.
    console.warn(`[stripe-webhook] user ${userId} no longer exists — skipping`);
    return false;
  }
  if (error) throw error;
  if (fields.tier) await syncUserProfileTier(userId, fields.tier);
  return true;
}

/**
 * Tier the user actually has right now, partner/invoice grants included
 * (lib/plan.js). This webhook only ever writes the Stripe columns (tier,
 * status, stripe_*, current_period_end) — never grant_* — so a Stripe event
 * can't overwrite a grant made with scripts/grant-plan.js.
 */
async function currentEffectiveTier(userId) {
  return (await loadPlan(supabase, userId)).tier;
}

/**
 * Email the user when their effective tier changed. Never throws — a failed
 * email must not make Stripe retry the webhook.
 */
async function notifyPlanChange({ userId, fromTier, toTier, canceled = false }) {
  try {
    if (!planChangeDirection(fromTier, toTier)) return;

    const { data: userData, error: userErr } = await supabase.auth.admin.getUserById(userId);
    const email = userData?.user?.email;
    if (userErr || !email) return;

    const { count } = await supabase
      .from("suppliers")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId);

    const { subject, html, text } = planChangedEmail({
      fromTier,
      toTier,
      supplierCount: count ?? 0,
      newLimit: TIER_LIMITS[toTier] ?? TIER_LIMITS.starter,
      canceled,
    });

    const day = new Date().toISOString().slice(0, 10);
    await sendEmail({
      to: email,
      subject,
      html,
      text,
      kind: "plan_changed",
      userId,
      // checkout.session.completed and subscription.updated often both fire
      // for one upgrade — this key sends the email once.
      dedupeKey: `plan:${userId}:${fromTier}>${toTier}:${day}`,
    });
  } catch (err) {
    captureError(err, { fn: "stripe-webhook", step: "notifyPlanChange", userId });
  }
}

async function userIdFromCustomer(customerId) {
  if (!customerId) return null;
  const { data } = await supabase
    .from("user_subscriptions")
    .select("user_id")
    .eq("stripe_customer_id", customerId)
    .maybeSingle();
  return data?.user_id ?? null;
}

async function resolveUserIdFromSubscription(subscription) {
  if (subscription.metadata?.user_id) return subscription.metadata.user_id;
  const customerId =
    typeof subscription.customer === "string"
      ? subscription.customer
      : subscription.customer?.id;
  return userIdFromCustomer(customerId);
}

async function handleCheckoutCompleted(session) {
  const userId = session.metadata?.user_id || session.client_reference_id;
  if (!userId) {
    console.warn("[stripe-webhook] checkout.session.completed: missing user_id");
    return;
  }

  const subscriptionId =
    typeof session.subscription === "string"
      ? session.subscription
      : session.subscription?.id;

  let subscription = null;
  if (subscriptionId) {
    subscription = await stripe.subscriptions.retrieve(subscriptionId);
  }

  const tier = (subscription && tierFromSubscription(subscription)) || "pro";
  const fromTier = await currentEffectiveTier(userId);

  const saved = await upsertUserSubscription(userId, {
    tier,
    status: "active",
    stripe_customer_id:
      typeof session.customer === "string" ? session.customer : session.customer?.id,
    stripe_subscription_id: subscriptionId ?? null,
    current_period_end: periodEndIso(subscription),
  });

  if (saved) {
    await notifyPlanChange({ userId, fromTier, toTier: await currentEffectiveTier(userId) });
  }
}

async function handleSubscriptionUpdated(subscription) {
  const userId = await resolveUserIdFromSubscription(subscription);
  if (!userId) {
    console.warn("[stripe-webhook] customer.subscription.updated: unknown user");
    return;
  }

  const tier = tierFromSubscription(subscription) || "starter";
  const customerId =
    typeof subscription.customer === "string"
      ? subscription.customer
      : subscription.customer?.id;
  const fromTier = await currentEffectiveTier(userId);

  const saved = await upsertUserSubscription(userId, {
    tier,
    status: subscription.status,
    stripe_customer_id: customerId,
    stripe_subscription_id: subscription.id,
    current_period_end: periodEndIso(subscription),
  });

  if (saved) {
    await notifyPlanChange({ userId, fromTier, toTier: await currentEffectiveTier(userId) });
  }
}

async function handleSubscriptionDeleted(subscription) {
  if (subscription.cancellation_details?.comment === ACCOUNT_DELETED_COMMENT) {
    // delete-account.js canceled this and is removing the user; nothing to update.
    return;
  }

  const userId = await resolveUserIdFromSubscription(subscription);
  if (!userId) {
    console.warn("[stripe-webhook] customer.subscription.deleted: unknown user");
    return;
  }

  const customerId =
    typeof subscription.customer === "string"
      ? subscription.customer
      : subscription.customer?.id;
  const fromTier = await currentEffectiveTier(userId);

  const saved = await upsertUserSubscription(userId, {
    tier: "starter",
    status: "canceled",
    stripe_customer_id: customerId,
    stripe_subscription_id: null,
    current_period_end: null,
  });

  if (saved) {
    // A running grant can keep the user on a paid tier after Stripe cancels.
    const toTier = await currentEffectiveTier(userId);
    await notifyPlanChange({ userId, fromTier, toTier, canceled: toTier === "starter" });
  }
}

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: "Method Not Allowed" };
  }

  const sig = event.headers["stripe-signature"] || event.headers["Stripe-Signature"];
  const rawBody = event.isBase64Encoded
    ? Buffer.from(event.body, "base64")
    : event.body;

  let stripeEvent;
  try {
    stripeEvent = stripe.webhooks.constructEvent(
      rawBody,
      sig,
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch (err) {
    console.error("[stripe-webhook] signature verification failed:", err.message);
    return { statusCode: 400, body: "Invalid signature" };
  }

  try {
    switch (stripeEvent.type) {
      case "checkout.session.completed":
        await handleCheckoutCompleted(stripeEvent.data.object);
        break;
      case "customer.subscription.updated":
        await handleSubscriptionUpdated(stripeEvent.data.object);
        break;
      case "customer.subscription.deleted":
        await handleSubscriptionDeleted(stripeEvent.data.object);
        break;
      default:
        break;
    }
  } catch (err) {
    captureError(err, { fn: "stripe-webhook", eventType: stripeEvent.type });
    console.error(`[stripe-webhook] ${stripeEvent.type}:`, err);
    // Non-2xx makes Stripe retry; the details stay in logs and Sentry.
    return { statusCode: 500, body: JSON.stringify({ error: "Webhook handler failed" }) };
  }

  return { statusCode: 200, body: JSON.stringify({ received: true }) };
};
