import type { Metadata } from "next";
import Link from "next/link";
import { LEGAL, SUB_PROCESSORS } from "@/lib/legal";
import { LegalPage, Section, List, Email } from "@/components/legal/LegalPage";

export const metadata: Metadata = {
  title: "Privacy Policy — SupplyPulse",
  description: "How SupplyPulse collects, uses and protects personal data.",
};

const link = "text-blue-600 underline underline-offset-2 dark:text-blue-400";

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      intro={
        <p>
          This policy explains how {LEGAL.companyName} (&ldquo;SupplyPulse&rdquo;,
          &ldquo;we&rdquo;) handles personal data. We follow Sri Lanka&rsquo;s
          Personal Data Protection Act, No. 9 of 2022 (as amended by Act No. 22
          of 2025) and, where they apply to you, the EU and UK GDPR.
        </p>
      }
    >
      <Section title="1. Who is responsible">
        <p>
          {LEGAL.companyName}, {LEGAL.address}, is the controller of the
          personal data described here. Privacy questions and requests:{" "}
          <Email address={LEGAL.privacyEmail} />.
        </p>
      </Section>

      <Section title="2. What we collect">
        <List
          items={[
            <><strong>Account data</strong> — your email address and a securely hashed password (handled by our authentication provider), your plan, and the date and version of the terms you accepted.</>,
            <><strong>Information you add</strong> — supplier names, countries, categories and criticality, alert thresholds, extra alert email addresses (only after their owner confirms them) and Slack webhook URLs.</>,
            <><strong>Records of your team&rsquo;s work</strong> — the action log (what was done about each finding, the name entered by the person who recorded it, and any note), decisions on watchlist matches, and saved monthly reports.</>,
            <><strong>Billing data</strong> — subscription status and payment-provider customer IDs. Card details are entered on our payment provider&rsquo;s page; we never see or store full card numbers.</>,
            <><strong>Email records</strong> — which service emails (alerts, digests, monthly reports, setup reminders, verifications, account notices) were sent to which address and when, so we can prevent duplicates and investigate delivery problems.</>,
            <><strong>Technical data</strong> — IP addresses (used briefly for rate limiting and abuse prevention), server logs and error reports, and the cookies described below.</>,
          ]}
        />
      </Section>

      <Section title="3. Information about other people in public sources">
        <p>
          To score a supplier, we search public news and web sources about that
          company. Results and AI summaries can mention people in a business
          capacity — for example a director named in a news article. We process
          this only to assess supplier risk for our customers, keep it with the
          score it belongs to, and link to the original source. Our legal basis
          is legitimate interests in supply-chain risk management.
        </p>
        <p>
          We also compare supplier names with official government sanctions and
          forced-labour lists (US OFAC, US DHS UFLPA Entity List, UK Sanctions
          List). We store only the entries for companies and other organisations
          from those lists, not entries for individuals, and show possible
          matches to the customer who added the supplier.
        </p>
        <p>
          If you are named in such information you can ask us to correct it,
          stop processing it or delete it — see{" "}
          <Link href="/contact" className={link}>contact</Link>.
        </p>
      </Section>

      <Section title="4. How we use data, and why we're allowed to">
        <List
          items={[
            <><strong>To provide the service</strong> (accounts, scans, scores, alerts, digests, billing) — necessary to perform our contract with you.</>,
            <><strong>To keep it secure and fair</strong> (bot protection, rate limits, abuse detection, error monitoring) — our legitimate interests.</>,
            <><strong>To measure cost and improve accuracy</strong>, using aggregated and de-identified data where possible — our legitimate interests.</>,
            <><strong>To meet legal obligations</strong> such as tax and accounting records.</>,
            <>We do not send marketing email without your consent. Digests and alerts are service emails you can turn off in your profile or via the unsubscribe link.</>,
          ]}
        />
      </Section>

      <Section title="5. AI processing">
        <p>
          Supplier names, the details you enter about them, and the public
          search results we retrieve are sent to our AI providers to extract
          signals and generate scores. We do not include your account email or
          billing details in these requests. Scores and recommendations are
          AI-generated and are labelled as such in the app.
        </p>
      </Section>

      <Section title="6. Who we share data with">
        <p>
          We do not sell personal data. We share it only with service providers
          who process it for us under contract, when required by law, or as
          part of a sale or reorganisation of our business (with notice to you).
          Our current providers:
        </p>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-700">
                <th className="py-2 pr-4 font-semibold">Provider</th>
                <th className="py-2 pr-4 font-semibold">Purpose</th>
                <th className="py-2 font-semibold">Location</th>
              </tr>
            </thead>
            <tbody>
              {SUB_PROCESSORS.map((p) => (
                <tr key={p.name} className="border-b border-slate-100 align-top dark:border-slate-800">
                  <td className="py-2 pr-4 font-medium">{p.name}</td>
                  <td className="py-2 pr-4">{p.purpose}</td>
                  <td className="py-2">{p.location}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="7. International transfers">
        <p>
          Several providers process data outside Sri Lanka, mainly in the United
          States. We rely on contractual safeguards with these providers
          (including standard contractual clauses where EU or UK law requires
          them) and will follow any transfer requirements issued by Sri
          Lanka&rsquo;s Data Protection Authority.
        </p>
      </Section>

      <Section title="8. How long we keep data">
        <List
          items={[
            "Account, supplier, score and alert data: for as long as your account is open.",
            "Action log entries can't be edited or deleted while your account is open, because they serve as your audit trail. Saved monthly reports are kept while your account is open.",
            "When you delete your account (Profile → Danger zone) we delete your account, suppliers, scores, signals, alert settings, scan history, screening results, action log and saved reports.",
            `Email delivery records: ${LEGAL.emailLogRetentionDays} days.`,
            `Database backups may retain deleted data for up to ${LEGAL.backupRetentionDays} days before it is overwritten.`,
            "Billing records: as long as tax and accounting law requires.",
          ]}
        />
      </Section>

      <Section title="9. Security">
        <p>
          Data is encrypted in transit. Access is restricted by row-level
          security so each customer can only read their own data, and all
          changes go through our server-side functions. Sign-up and sign-in are
          protected against bots, and every endpoint is rate limited. No system
          is perfectly secure; report vulnerabilities to{" "}
          <Email address={LEGAL.securityEmail} />.
        </p>
      </Section>

      <Section title="10. Your rights">
        <p>
          Depending on where you are, you can ask to access, correct, delete or
          receive a copy of your personal data, object to or restrict our use of
          it, and withdraw consent you have given. You can delete your account
          yourself at any time from your profile. For anything else email{" "}
          <Email address={LEGAL.privacyEmail} />; we respond within one month.
        </p>
        <p>
          You can also complain to the Data Protection Authority of Sri Lanka,
          or to the data protection authority where you live or work.
        </p>
      </Section>

      <Section title="11. Cookies">
        <p>We use only cookies needed to run the site — no advertising or analytics cookies:</p>
        <List
          items={[
            "Authentication cookies that keep you signed in.",
            "A theme cookie (sp-theme) that remembers light or dark mode.",
            "Cloudflare Turnstile on sign-up and sign-in forms, which may set cookies to tell people from bots.",
          ]}
        />
      </Section>

      <Section title="12. Children">
        <p>SupplyPulse is a business service and is not intended for anyone under 18.</p>
      </Section>

      <Section title="13. Changes">
        <p>
          We will post updates here and, for material changes, notify you by
          email or in the app before they take effect.
        </p>
      </Section>
    </LegalPage>
  );
}
