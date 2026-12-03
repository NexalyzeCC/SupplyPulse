import type { Metadata } from "next";
import { LEGAL } from "@/lib/legal";
import { LegalPage, Section, List, Email } from "@/components/legal/LegalPage";

export const metadata: Metadata = {
  title: "Contact & corrections — SupplyPulse",
  description: "Contact SupplyPulse, or ask us to correct information about a company.",
};

export default function ContactPage() {
  return (
    <LegalPage title="Contact & corrections">
      <Section title="Support">
        <p>
          Questions about your account, billing or how SupplyPulse works:{" "}
          <Email address={LEGAL.supportEmail} />.
        </p>
      </Section>

      <Section id="corrections" title="Corrections for companies and individuals">
        <p>
          SupplyPulse summarises public information about companies for our
          customers. If you represent a company, or you are a person mentioned
          in that information, and you believe something we hold is wrong,
          misattributed or out of date, email{" "}
          <Email address={LEGAL.disputesEmail} /> with:
        </p>
        <List
          items={[
            "the company's full legal name and country;",
            "what you believe is incorrect, and the source link if you have it;",
            "any public evidence that supports the correction;",
            "how we can contact you.",
          ]}
        />
        <p>What happens next:</p>
        <List
          items={[
            `We acknowledge your request within ${LEGAL.disputeResponseDays} business days.`,
            "We review the sources. If a signal is about a different company or is clearly wrong, we remove it and re-score affected suppliers.",
            "We tell you the outcome. For privacy and confidentiality, we can't tell you which customers monitor a company.",
          ]}
        />
      </Section>

      <Section title="Privacy requests">
        <p>
          To access, correct or delete your personal data, email{" "}
          <Email address={LEGAL.privacyEmail} />. Account holders can delete
          their account directly from their profile.
        </p>
      </Section>

      <Section title="Security">
        <p>
          Report vulnerabilities to <Email address={LEGAL.securityEmail} />.
        </p>
      </Section>

      <Section title="Company details">
        <p>
          {LEGAL.companyName} · Registration no. {LEGAL.registrationNo} ·{" "}
          {LEGAL.address}
        </p>
      </Section>
    </LegalPage>
  );
}
