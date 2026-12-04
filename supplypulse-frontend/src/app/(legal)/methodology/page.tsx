import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, Section, List } from "@/components/legal/LegalPage";

export const metadata: Metadata = {
  title: "How scores work — SupplyPulse",
  description: "How SupplyPulse produces supplier health scores, screens suppliers against watchlists, and the limits of both.",
};

const link = "text-blue-600 underline underline-offset-2 dark:text-blue-400";

export default function MethodologyPage() {
  return (
    <LegalPage
      title="How SupplyPulse scores work"
      intro={
        <p>
          A SupplyPulse score is an automated, AI-generated indicator built from
          public information. This page explains what goes into it, how often
          it updates, and — just as important — what it can&rsquo;t tell you.
        </p>
      }
    >
      <Section title="What the score means">
        <p>
          Each supplier gets a score from 0 to 100. Higher means fewer and less
          serious risk signals were found in public sources.
        </p>
        <List
          items={[
            <><strong>70–100 Healthy</strong> — no significant risk signals found.</>,
            <><strong>40–69 At risk</strong> — signals worth reviewing.</>,
            <><strong>0–39 Critical</strong> — serious signals; check the sources now.</>,
          ]}
        />
        <p>
          The trend (improving, stable or deteriorating) compares the latest
          assessment with earlier ones. The score is not a credit rating and is
          not a prediction that a supplier will or won&rsquo;t fail.
        </p>
      </Section>

      <Section title="How a full scan works">
        <List
          items={[
            <><strong>Search.</strong> We run targeted web searches about the supplier across eleven risk categories: forced labour, child labour, wages and hours, health and safety, environment, sanctions and trade, financial distress, operational disruption, legal and regulatory action, leadership, and other news.</>,
            <><strong>Extract.</strong> An AI model reads the results and pulls out individual risk signals, each with a risk category, severity, confidence and a link to its source. Search results are treated as untrusted text and screened before the AI sees them.</>,
            <><strong>Score.</strong> A second AI model weighs the signals against the supplier&rsquo;s country, category and the criticality you set, and produces the score, trend, a short summary and recommended actions.</>,
            <><strong>Record.</strong> The score and its signals are saved, so you can see the history and the evidence behind every number.</>,
          ]}
        />
        <p>
          The AI models are currently provided by OpenAI. Summaries and
          recommendations are AI-generated and labelled as such in the app.
        </p>
      </Section>

      <Section title="How often scores update">
        <List
          items={[
            <><strong>Free:</strong> a full re-score every Monday.</>,
            <><strong>Teams and Business:</strong> a daily news check for every supplier, plus a full re-score once a week. If the daily check finds new, material news, the supplier is re-scored immediately.</>,
            <><strong>On-demand scans</strong> are available within your plan&rsquo;s limits. A supplier is fully scored at most once per day.</>,
          ]}
        />
      </Section>

      <Section title="Coverage">
        <p>
          Next to each score we show how much public coverage it rests on, counted
          over the last 90 days:
        </p>
        <List
          items={[
            <><strong>Good coverage</strong> — at least 3 signals from at least 3 different websites.</>,
            <><strong>Limited coverage</strong> — some signals, but fewer sources.</>,
            <><strong>Low coverage</strong> — nothing found. A high score with low coverage means little was found, not that the supplier is healthy.</>,
          ]}
        />
      </Section>

      <Section title="Watchlist screening">
        <p>
          Separately from the score, every supplier is checked by name against
          official lists, downloaded from their publishers:
        </p>
        <List
          items={[
            <>US Treasury OFAC Specially Designated Nationals (SDN) list and Consolidated (non-SDN) sanctions list.</>,
            <>US Department of Homeland Security UFLPA Entity List (forced labour).</>,
            <>UK Sanctions List.</>,
          ]}
        />
        <p>
          Lists are refreshed daily, and the date each list was last updated is
          shown in the app. If a download fails or a list suddenly shrinks by more
          than 20%, we keep the previous version rather than silently drop entries.
          Suppliers are screened when added or imported, after every list update,
          and when their name changes.
        </p>
        <p>
          Matching compares names only. Legal forms such as Ltd, Pvt, Inc or GmbH
          are ignored, and a match needs at least one shared distinctive word, not
          just common words like &ldquo;trading&rdquo; or &ldquo;industries&rdquo;.
          At most the 5 closest matches are shown per supplier.
        </p>
        <p>
          <strong>
            Every result is a potential name match, not a determination.
          </strong>{" "}
          Different companies often share names. A person on your team must
          confirm or dismiss each match after checking details such as address,
          registration number and ownership against the official list entry.
          Screening is not a substitute for a licensed sanctions-screening service
          where the law requires one.
        </p>
      </Section>

      <Section title="Action log and monthly report">
        <p>
          Your team can record what it did about each finding (reviewed, no action
          needed, action taken, escalated, resolved) and every watchlist decision.
          These entries can&rsquo;t be edited or deleted, so they form an audit trail.
        </p>
        <p>
          On the 1st of each month we save a report of the previous month: suppliers
          monitored, scans run, lists checked, findings and actions taken. It says
          &ldquo;no adverse findings&rdquo; only when every supplier was scanned and
          screened, every list was available and no finding of medium severity or
          above, and no open watchlist match, was recorded. Otherwise it says what
          was found or what was missing.
        </p>
      </Section>

      <Section title="When we alert you">
        <p>An alert is sent to your verified email addresses and Slack channels when a new score:</p>
        <List
          items={[
            "falls below the alert threshold you set for that supplier, or",
            "drops by 10 points or more since the previous score.",
          ]}
        />
      </Section>

      <Section title="Limits you should know about">
        <List
          items={[
            <><strong>No news isn&rsquo;t proof of health.</strong> Small, private and non-English-speaking suppliers often get little coverage, so a high score can simply mean little was found.</>,
            <><strong>Name confusion.</strong> Companies with similar names can be mixed up, in news results and in watchlist matches. Adding the country and category improves accuracy; always check the linked sources and the official list entry.</>,
            <><strong>Watchlists change.</strong> A supplier can be added to a list after it was last screened; we re-screen daily, but there is always a short delay after a publisher updates a list.</>,
            <><strong>AI can be wrong.</strong> Models can misread an article, misjudge its importance or summarise it inaccurately.</>,
            <><strong>Sources can be wrong or out of date</strong>, and we can only see what is publicly available — not private financials, audits or contracts.</>,
            <><strong>It&rsquo;s not compliance.</strong> SupplyPulse can support your own due-diligence process, but using it does not make you or your suppliers compliant with any law or customer requirement.</>,
          ]}
        />
        <p>
          Treat a score as a prompt to look closer, not as a conclusion. Verify
          anything material with the supplier or with qualified professionals
          before acting.
        </p>
      </Section>

      <Section title="Corrections">
        <p>
          If you believe a signal is wrong or about a different company, tell
          us — see{" "}
          <Link href="/contact" className={link}>contact and corrections</Link>.
          Full terms are in our{" "}
          <Link href="/terms" className={link}>Terms of Service</Link>.
        </p>
      </Section>
    </LegalPage>
  );
}
