import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, Mail, MessageCircle } from "lucide-react";
import { PARTNER_PROGRAMME, partnerEmail, partnerWhatsAppUrl } from "@/lib/partners";

export const metadata: Metadata = {
  title: "Design partners — SupplyPulse",
  description:
    "Use SupplyPulse free until April 2027 and help shape it. We're picking a small group of companies that buy from or sell through many suppliers.",
};

const OFFER = [
  `${PARTNER_PROGRAMME.planName}-level access, free until ${PARTNER_PROGRAMME.accessUntil}`,
  "Help importing your supplier list — we do it with you on a call",
  "A direct WhatsApp line to the founders",
  "An early say in what we build next",
  "A founding-customer discount when you decide to stay",
];

const ASK = [
  "Use SupplyPulse at least once a week",
  "30 minutes of feedback every two weeks",
  "Tell us honestly what's useful and what isn't",
  "Optionally, let us quote you anonymously",
];

const WHAT_IT_DOES = [
  "Watches your key suppliers and scores each one 0–100 from public news and web sources",
  "Flags forced labour, child labour, wages, health and safety, environment, sanctions, financial distress, disruption, legal and leadership risks",
  "Emails or Slacks you when a score crosses your threshold or drops sharply",
  "Shows how much public coverage each score is based on",
  "Screens every supplier against the US (OFAC, UFLPA) and UK sanctions and forced-labour lists",
  "Keeps a log of what your team did about each finding, and a monthly report you can hand to a buyer",
];

function Card({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="rounded-2xl border border-slate-200 p-6 dark:border-slate-800">
      <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h2>
      <ul className="mt-4 space-y-2.5">
        {items.map((item) => (
          <li key={item} className="flex items-start gap-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
            <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-emerald-500" />
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function PartnersPage() {
  const email = partnerEmail();
  const whatsapp = partnerWhatsAppUrl();
  const subject = encodeURIComponent("SupplyPulse design partner");

  return (
    <div className="mx-auto max-w-4xl px-6 py-14">
      <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
        Design partner programme
      </p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl dark:text-slate-100">
        Know about supplier trouble before it reaches you.
      </h1>
      <p className="mt-4 max-w-2xl text-base leading-7 text-slate-600 dark:text-slate-300">
        We&apos;re picking {PARTNER_PROGRAMME.seats} companies to use SupplyPulse free until{" "}
        {PARTNER_PROGRAMME.accessUntil}, in return for honest feedback. It suits exporters,
        manufacturers, distributors and importers who depend on a list of key suppliers.
      </p>

      <div className="mt-8 flex flex-wrap gap-3">
        <a
          href={`mailto:${email}?subject=${subject}`}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
        >
          <Mail className="h-4 w-4" /> Email us
        </a>
        {whatsapp && (
          <a
            href={whatsapp}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
          >
            <MessageCircle className="h-4 w-4" /> WhatsApp us
          </a>
        )}
      </div>

      <div className="mt-12 grid gap-5 md:grid-cols-2">
        <Card title="What you get" items={OFFER} />
        <Card title="What we ask" items={ASK} />
      </div>

      <div className="mt-5">
        <Card title="What SupplyPulse does" items={WHAT_IT_DOES} />
      </div>

      <p className="mt-10 text-sm leading-6 text-slate-500 dark:text-slate-400">
        Want to see it first? Send us 5 of your key suppliers and we&apos;ll send back a check on
        each within 48 hours. Read <Link href="/methodology" className="underline">how scores work</Link>{" "}
        and our <Link href="/privacy" className="underline">privacy policy</Link>.
      </p>
    </div>
  );
}
