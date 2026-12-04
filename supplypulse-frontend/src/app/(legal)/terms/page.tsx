import type { Metadata } from "next";
import Link from "next/link";
import { LEGAL } from "@/lib/legal";
import { LegalPage, Section, List, Email } from "@/components/legal/LegalPage";

export const metadata: Metadata = {
  title: "Terms of Service — SupplyPulse",
  description: "The terms that govern your use of SupplyPulse.",
};

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of Service"
      intro={
        <p>
          These terms are an agreement between you (and the organisation you
          use SupplyPulse for) and {LEGAL.companyName}, trading as{" "}
          {LEGAL.tradingName} (&ldquo;we&rdquo;, &ldquo;us&rdquo;). By creating
          an account or using the service you accept them. If you don&rsquo;t
          agree, don&rsquo;t use SupplyPulse.
        </p>
      }
    >
      <Section title="1. Who we are">
        <p>
          {LEGAL.companyName}, company registration number {LEGAL.registrationNo},
          registered at {LEGAL.address}. Contact: <Email address={LEGAL.supportEmail} />.
        </p>
      </Section>

      <Section title="2. What SupplyPulse does">
        <p>
          SupplyPulse monitors suppliers you add by searching publicly available
          web and news sources, using AI to extract risk signals, and producing
          a 0–100 health score, a trend, recommendations and alerts. It also
          compares supplier names with official sanctions and forced-labour
          watchlists, keeps a log of the actions your team records, and produces
          a monthly report. How this works, and its limits, is described on our{" "}
          <Link href="/methodology" className="text-blue-600 underline underline-offset-2 dark:text-blue-400">
            methodology page
          </Link>.
        </p>
      </Section>

      <Section title="3. Scores are indicators, not advice">
        <p>
          <strong>Please read this section carefully.</strong> Scores, signals,
          summaries and recommendations are generated automatically by AI from
          public sources. They:
        </p>
        <List
          items={[
            "are decision-support indicators only — not financial, legal, credit, investment or compliance advice;",
            "are not a credit rating and not a statement of fact about any company or person;",
            "can be incomplete, out of date or wrong, including by confusing companies with similar names;",
            "include watchlist results that are potential name matches, not determinations: you must confirm or dismiss each one yourself, and SupplyPulse is not a licensed sanctions-screening service;",
            "include monthly reports that summarise what SupplyPulse found and what your team recorded, not an audit or certification of any supplier;",
            "do not make you or anyone else compliant with any law, regulation or customer requirement.",
          ]}
        />
        <p>
          You are responsible for your own decisions and for verifying anything
          material with the supplier, the original sources or qualified
          professionals before you act on it. You must not rely on SupplyPulse
          as your only source of information about a supplier.
        </p>
      </Section>

      <Section title="4. Your account">
        <List
          items={[
            "SupplyPulse is for business use. You must be at least 18 and able to accept these terms for your organisation.",
            "Give accurate account information and keep your password secure. You are responsible for activity under your account.",
            "Tell us promptly if you believe your account has been accessed without permission.",
          ]}
        />
      </Section>

      <Section title="5. Plans, billing and cancellation">
        <List
          items={[
            "Paid plans are billed in advance through our payment provider and renew automatically until cancelled.",
            "You can cancel or change plan at any time from your profile's billing portal. Cancellation takes effect at the end of the current billing period.",
            "Fees are non-refundable except where required by law or stated otherwise in writing.",
            "We may change prices with at least 30 days' notice. The new price applies from your next renewal after the notice period.",
            "Each plan includes the supplier, scan and feature limits shown on the plan at the time you subscribe. Limits exist to keep the service affordable; we may enforce them automatically.",
          ]}
        />
      </Section>

      <Section title="6. Acceptable use">
        <p>You must not:</p>
        <List
          items={[
            "use SupplyPulse for anything unlawful, or to harass, defame or discriminate against any company or person;",
            "publish, sell or redistribute scores or signals as statements of fact about a supplier, or present them as a credit rating;",
            "resell or provide the service to third parties without our written agreement;",
            "scrape the service, circumvent plan limits or rate limits, or create accounts to obtain extra free usage;",
            "probe, scan or test the security of the service except under our security policy (see /.well-known/security.txt);",
            "upload malicious code or interfere with the service or other customers.",
          ]}
        />
      </Section>

      <Section title="7. Your data">
        <p>
          You keep ownership of the supplier lists and other information you put
          into SupplyPulse. You give us permission to use it to run, secure and
          improve the service. We may use aggregated, de-identified information
          (which does not identify you or your suppliers to anyone else) to
          improve our methods. How we handle personal data is explained in our{" "}
          <Link href="/privacy" className="text-blue-600 underline underline-offset-2 dark:text-blue-400">
            Privacy Policy
          </Link>.
        </p>
        <p>
          Entries in the action log can&rsquo;t be changed or deleted once
          recorded, so the log stays a reliable record. You are responsible for
          what your team writes in it; don&rsquo;t include sensitive personal
          data in notes.
        </p>
      </Section>

      <Section title="8. Third-party sources and services">
        <p>
          Signals link to articles and documents owned by third parties. We do
          not control or verify them and are not responsible for their content
          or availability. The service also relies on third-party providers
          (hosting, AI, search, email, payments) listed in the Privacy Policy.
        </p>
      </Section>

      <Section title="9. Availability and changes">
        <p>
          We aim to keep SupplyPulse available and accurate but do not guarantee
          uninterrupted or error-free operation. Scans can be delayed or fail.
          We may change, add or remove features; if a change materially reduces
          a paid plan, we will tell you in advance and you may cancel.
        </p>
      </Section>

      <Section title="10. Disclaimers">
        <p>
          To the extent permitted by law, the service is provided &ldquo;as
          is&rdquo; and &ldquo;as available&rdquo;, without warranties of
          accuracy, completeness, fitness for a particular purpose or
          non-infringement.
        </p>
      </Section>

      <Section title="11. Limitation of liability">
        <List
          items={[
            "We are not liable for decisions you make, or losses you suffer, based on scores, signals, alerts or recommendations, or on their absence.",
            "We are not liable for indirect or consequential loss, or for loss of profit, revenue, business, contracts or data.",
            "Our total liability for all claims arising from the service is limited to the fees you paid us in the 12 months before the event giving rise to the claim (or USD 100 if you use a free plan).",
            "Nothing in these terms limits liability that cannot be limited by law.",
          ]}
        />
      </Section>

      <Section title="12. Indemnity">
        <p>
          You will compensate us for claims and losses arising from your breach
          of these terms or your unlawful use of the service, including any
          claim by a third party that you published or misused information
          from SupplyPulse.
        </p>
      </Section>

      <Section title="13. Suspension and termination">
        <p>
          You can stop using SupplyPulse and delete your account at any time
          from your profile. We may suspend or close accounts that breach these
          terms, put the service or others at risk, or remain unpaid. Sections
          3 and 10–15 survive termination.
        </p>
      </Section>

      <Section title="14. Changes to these terms">
        <p>
          We may update these terms. For material changes we will notify you by
          email or in the app at least 14 days before they take effect.
          Continuing to use SupplyPulse after that means you accept the updated
          terms.
        </p>
      </Section>

      <Section title="15. Governing law and disputes">
        <p>
          These terms are governed by {LEGAL.governingLaw}. Disputes will be
          handled by {LEGAL.courts}, unless the law where you are based gives
          you the right to bring proceedings elsewhere. Please contact us first
          — most issues can be resolved quickly.
        </p>
      </Section>

      <Section title="16. Contact">
        <p>
          Questions about these terms: <Email address={LEGAL.supportEmail} />.
          Requests to correct information about a supplier: see our{" "}
          <Link href="/contact" className="text-blue-600 underline underline-offset-2 dark:text-blue-400">
            contact page
          </Link>.
        </p>
      </Section>
    </LegalPage>
  );
}
