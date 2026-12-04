import Link from "next/link";
import Image from "next/image";
import SiteFooter from "@/components/layout/SiteFooter";

/** Public layout for /terms, /privacy, /methodology, /contact, /partners and /pricing. */
export default function LegalLayout({ children }: { children: React.ReactNode }) {
  // <body> is a flex row; one column wrapper keeps header, page and footer stacked.
  return (
    <div className="flex min-h-screen w-full flex-col bg-white dark:bg-slate-950">
      <header className="border-b border-slate-200 dark:border-slate-800">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-6">
          <Link href="/" className="flex shrink-0 items-center">
            <Image
              src="/supplypulse-logo-no-bg.png"
              alt="SupplyPulse"
              width={150}
              height={45}
              className="h-8 w-auto object-contain"
            />
          </Link>
          <Link
            href="/login"
            className="text-sm font-medium text-slate-600 transition-colors hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
          >
            Sign in
          </Link>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <SiteFooter />
    </div>
  );
}
