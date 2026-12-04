import Link from "next/link";
import Image from "next/image";

export const LEGAL_LINKS = [
  { href: "/pricing",     label: "Pricing" },
  { href: "/partners",    label: "Design partners" },
  { href: "/terms",       label: "Terms" },
  { href: "/privacy",     label: "Privacy" },
  { href: "/methodology", label: "How scores work" },
  { href: "/contact",     label: "Contact" },
] as const;

const DISCLAIMER =
  "Risk scores are AI-generated indicators only — not financial, legal, or investment advice. Always validate with qualified professionals before acting.";

/**
 * Site-wide footer with the legal links.
 *  - "dark"    — the landing page (always dark)
 *  - "compact" — auth, legal and in-app pages (follows the theme)
 */
export default function SiteFooter({ variant = "compact" }: { variant?: "dark" | "compact" }) {
  const year = new Date().getFullYear();

  if (variant === "dark") {
    return (
      <footer className="border-t border-slate-800 bg-slate-950 px-6 py-8">
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-4 sm:flex-row">
          <Link href="/" className="flex shrink-0 items-center">
            <Image
              src="/supplypulse-logo-no-bg.png"
              alt="SupplyPulse"
              width={160}
              height={48}
              className="h-8 w-auto object-contain opacity-90 transition-opacity hover:opacity-100 sm:h-9"
            />
          </Link>
          <p className="max-w-md text-center text-xs text-slate-500 sm:text-left">{DISCLAIMER}</p>
          <div className="flex shrink-0 flex-col items-center gap-1 text-xs sm:items-end">
            <nav aria-label="Legal" className="flex flex-wrap justify-center gap-x-3 gap-y-1">
              {LEGAL_LINKS.map((l) => (
                <Link key={l.href} href={l.href} className="text-slate-400 transition-colors hover:text-white">
                  {l.label}
                </Link>
              ))}
            </nav>
            <p className="text-slate-600">© {year} SupplyPulse</p>
            <p className="text-slate-500">
              Developed by{" "}
              <a
                href="https://nexalyze-web.vercel.app/"
                target="_blank"
                rel="noopener noreferrer"
                className="text-slate-400 underline underline-offset-2 transition-colors hover:text-white"
              >
                Nexalyze
              </a>
            </p>
          </div>
        </div>
      </footer>
    );
  }

  return (
    <footer className="border-t border-slate-200 px-6 py-5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
      <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-3 sm:flex-row">
        <p>© {year} SupplyPulse · Scores are indicators, not advice.</p>
        <nav aria-label="Legal" className="flex flex-wrap justify-center gap-x-4 gap-y-1">
          {LEGAL_LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="transition-colors hover:text-slate-900 dark:hover:text-slate-100"
            >
              {l.label}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}
