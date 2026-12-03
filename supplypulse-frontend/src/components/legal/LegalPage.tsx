import type { ReactNode } from "react";
import { LEGAL, hasPlaceholders } from "@/lib/legal";

/**
 * Building blocks for the legal pages (Terms, Privacy, Methodology, Contact).
 * Plain Tailwind — the typography plugin isn't installed.
 */

export function DraftNotice() {
  if (!LEGAL.isDraft) return null;
  return (
    <div
      role="note"
      className="mb-8 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200"
    >
      <strong className="font-semibold">Draft — pending legal review.</strong>{" "}
      This document is not final. Bracketed items such as [COMPANY LEGAL NAME]
      will be completed once the company is registered.
    </div>
  );
}

export function LegalPage({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: ReactNode;
  children: ReactNode;
}) {
  return (
    <article className="mx-auto w-full max-w-3xl px-6 py-12 sm:py-16">
      <DraftNotice />
      <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
        {title}
      </h1>
      <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
        Effective {LEGAL.effectiveDate}
      </p>
      {intro && (
        <div className="mt-6 text-base leading-7 text-slate-700 dark:text-slate-300">{intro}</div>
      )}
      <div className="mt-8 space-y-10">{children}</div>
    </article>
  );
}

export function Section({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24">
      <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">{title}</h2>
      <div className="mt-3 space-y-3 text-[15px] leading-7 text-slate-700 dark:text-slate-300">
        {children}
      </div>
    </section>
  );
}

export function List({ items }: { items: ReactNode[] }) {
  return (
    <ul className="list-disc space-y-1.5 pl-5 marker:text-slate-400">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}

/** A mailto link, or the bare placeholder text while the address is unset. */
export function Email({ address }: { address: string }) {
  if (hasPlaceholders(address)) {
    return <span className="rounded bg-amber-100 px-1 font-mono text-sm text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">{address}</span>;
  }
  return (
    <a href={`mailto:${address}`} className="font-medium text-blue-600 underline underline-offset-2 hover:text-blue-800 dark:text-blue-400">
      {address}
    </a>
  );
}
