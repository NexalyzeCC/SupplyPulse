import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { PLANS, TIER_ORDER, checkoutEnabled, formatPrice, type Tier } from "@/lib/plans";
import { PARTNER_PROGRAMME, partnerEmail } from "@/lib/partners";

export const metadata: Metadata = {
  title: "Pricing — SupplyPulse",
  description:
    "Supplier risk monitoring, sanctions and forced-labour screening and monthly due-diligence reports. Start free with 3 suppliers.",
};

const HIGHLIGHT: Tier = "pro";

export default function PricingPage() {
  const online = checkoutEnabled();
  const email = partnerEmail();

  function cta(tier: Tier) {
    if (tier === "starter" || online) {
      return { href: "/signup", label: tier === "starter" ? "Start free" : `Start with ${PLANS[tier].name}`, external: false };
    }
    const subject = encodeURIComponent(`SupplyPulse ${PLANS[tier].name} plan`);
    return { href: `mailto:${email}?subject=${subject}`, label: "Contact us", external: true };
  }

  return (
    <div className="mx-auto max-w-5xl px-6 py-14">
      <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">Pricing</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl dark:text-slate-100">
        One price per month, no setup fee.
      </h1>
      <p className="mt-4 max-w-2xl text-base leading-7 text-slate-600 dark:text-slate-300">
        Every plan includes risk scores from public news and web sources, sanctions and forced-labour
        watchlist screening and a monthly due-diligence report. Paid plans check the news daily.
      </p>

      <div className="mt-6 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200">
        <strong>Design partners:</strong> we&apos;re giving {PARTNER_PROGRAMME.seats} companies{" "}
        {PARTNER_PROGRAMME.planName}-level access free until {PARTNER_PROGRAMME.accessUntil} in return for feedback.{" "}
        <Link href="/partners" className="font-semibold underline">See the programme</Link>.
      </div>

      <div className="mt-10 grid gap-5 md:grid-cols-3">
        {TIER_ORDER.map((tier) => {
          const plan = PLANS[tier];
          const action = cta(tier);
          const highlight = tier === HIGHLIGHT;
          return (
            <div
              key={tier}
              className={`flex flex-col rounded-2xl border p-6 ${
                highlight
                  ? "border-blue-500 shadow-md ring-1 ring-blue-500"
                  : "border-slate-200 dark:border-slate-800"
              }`}
            >
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{plan.name}</h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{plan.tagline}</p>
              <p className="mt-5">
                <span className="text-4xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  ${formatPrice(plan.priceUsd)}
                </span>
                <span className="text-sm text-slate-500"> / month</span>
              </p>
              <ul className="mt-6 flex-1 space-y-2.5">
                {plan.features.map((f) => (
                  <li key={f} className="flex items-start gap-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
                    <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-emerald-500" />
                    {f}
                  </li>
                ))}
              </ul>
              {action.external ? (
                <a
                  href={action.href}
                  className="mt-6 rounded-lg border border-slate-300 px-4 py-2.5 text-center text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800"
                >
                  {action.label}
                </a>
              ) : (
                <Link
                  href={action.href}
                  className={`mt-6 rounded-lg px-4 py-2.5 text-center text-sm font-semibold ${
                    highlight
                      ? "bg-blue-600 text-white hover:bg-blue-700"
                      : "border border-slate-300 text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800"
                  }`}
                >
                  {action.label}
                </Link>
              )}
            </div>
          );
        })}
      </div>

      {!online && (
        <p className="mt-6 text-sm text-slate-500 dark:text-slate-400">
          Online card payment is coming soon. Until then we set up paid plans by invoice: email{" "}
          <a href={`mailto:${email}`} className="underline">{email}</a> and we&apos;ll reply within one working day.
        </p>
      )}

      <p className="mt-10 text-sm leading-6 text-slate-500 dark:text-slate-400">
        Prices are in US dollars and exclude any taxes that apply. Read{" "}
        <Link href="/methodology" className="underline">how scores and screening work</Link>, our{" "}
        <Link href="/terms" className="underline">terms</Link> and our{" "}
        <Link href="/privacy" className="underline">privacy policy</Link>.
      </p>
    </div>
  );
}
