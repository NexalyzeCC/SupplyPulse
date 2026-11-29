import { redirect } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import {
  ShieldCheck,
  Zap,
  Bell,
  BarChart3,
  ArrowRight,
  CheckCircle2,
} from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import GradientWaves from "@/components/ui/GradientWaves";

// ─── Auth check ───────────────────────────────────────────────────────────────

async function getUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}

// ─── Feature cards ────────────────────────────────────────────────────────────

const FEATURES = [
  {
    icon: Zap,
    title: "Score in under 60 seconds",
    body: "The AI agent searches news, legal filings, and financial signals, then synthesises a 0–100 health score the moment you add a supplier.",
    iconCls: "text-blue-600 dark:text-blue-400",
    bgCls: "bg-blue-50 dark:bg-blue-950/40",
  },
  {
    icon: BarChart3,
    title: "30/60/90-day trajectory",
    body: "Daily scans build a score history. Spot a deteriorating trend days before it becomes a supply disruption — not after.",
    iconCls: "text-indigo-600 dark:text-indigo-400",
    bgCls: "bg-indigo-50 dark:bg-indigo-950/40",
  },
  {
    icon: Bell,
    title: "Threshold alerts",
    body: "Set a score threshold per supplier. Email and Slack notifications fire automatically when the score drops and falls more than 10 points.",
    iconCls: "text-violet-600 dark:text-violet-400",
    bgCls: "bg-violet-50 dark:bg-violet-950/40",
  },
] as const;

// ─── Page ─────────────────────────────────────────────────────────────────────

export default async function LandingPage() {
  const user = await getUser();

  // Authenticated users go straight to the app
  if (user) redirect("/dashboard");

  return (
    <div className="flex min-h-screen w-full flex-col overflow-x-hidden bg-white dark:bg-slate-950">

      {/* ── Nav ── */}
      <header className="fixed inset-x-0 top-0 z-50 border-b border-slate-200/60 bg-white/80 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-950/80">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <Link href="/" className="flex items-center gap-2">
            <Image
              src="/supplypulse-logo-no-bg.png"
              alt="SupplyPulse"
              width={160}
              height={55}
              priority
              className="h-8 sm:h-9 w-auto object-contain"
            />
          </Link>
          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="text-sm font-medium text-slate-600 transition-colors hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
            >
              Sign in
            </Link>
            <Link
              href="/signup"
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 transition-colors"
            >
              Get started free
            </Link>
          </div>
        </div>
      </header>

      {/* ── Hero & Features Unified Section with Continuous Wave Background ── */}
      <div className="relative w-full overflow-hidden bg-slate-950">
        {/* Animated Gradient Waves Background extending down behind features */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 z-0 h-[1250px] sm:h-[1380px] lg:h-[1480px]"
          style={{
            maskImage:
              "linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,1) 42%, rgba(0,0,0,0.65) 65%, rgba(0,0,0,0.2) 85%, transparent 100%)",
            WebkitMaskImage:
              "linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,1) 42%, rgba(0,0,0,0.65) 65%, rgba(0,0,0,0.2) 85%, transparent 100%)",
          }}
        >
          <div className="pointer-events-auto h-full w-full">
            <GradientWaves
              horizonColor="#1d4ed8"
              waveColor="#38bdf8"
              crestColor="#ffffff"
              speed={0.4}
              amplitude={2.5}
              relief={1}
              lightAngle={120}
              mouseInteraction
              swellOnClick
              lightMode={false}
              waveScale={0.6}
              waveRatio={0.9}
              swell={35}
              turbulence={20}
              tilt={64}
              zoom={1}
              height={5.5}
              fogDepth={15}
              sheen={0.3}
              brightness={1.1}
              opacity={1}
              grain={0.15}
              quality="medium"
              intro
              parallaxStrength={0.5}
              mouseStrength={0.6}
              paused={false}
            />
          </div>
        </div>

        {/* Ambient atmospheric glow bridging the hero into the features */}
        <div
          aria-hidden
          className="pointer-events-none absolute left-1/2 top-[520px] -translate-x-1/2 h-[500px] w-[900px] rounded-full bg-blue-600/15 blur-[140px] z-0"
        />

        {/* ── Hero ── */}
        <section className="relative z-10 flex min-h-[620px] flex-col items-center justify-center px-6 pb-16 pt-32 text-center sm:pb-20 sm:pt-36 lg:min-h-[680px] lg:pt-40">
          <div className="relative mx-auto max-w-3xl">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-blue-400/30 bg-slate-900/70 px-4 py-1.5 text-xs sm:text-sm font-medium text-blue-300 backdrop-blur-md shadow-lg shadow-blue-950/50">
              <Zap className="h-3.5 w-3.5 text-blue-400" />
              AI-powered supply chain risk intelligence
            </div>

            <h1 className="text-4xl font-extrabold leading-tight tracking-tight text-white drop-shadow-md sm:text-5xl lg:text-6xl">
              Monitor supplier risk{" "}
              <span className="text-sky-300">
                before it becomes a crisis
              </span>
            </h1>

            <p className="mx-auto mt-6 max-w-xl text-base sm:text-lg leading-relaxed text-slate-200 drop-shadow">
              Add a supplier. The AI agent scans news, legal filings, and
              financial signals and returns a 0–100 health score with an action
              plan — in under 60 seconds.
            </p>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
              <Link
                href="/signup"
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-7 py-3.5 text-sm font-semibold text-white shadow-xl shadow-blue-600/35 transition-all hover:bg-blue-500 hover:scale-[1.02]"
              >
                Get started free
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/70 px-7 py-3.5 text-sm font-semibold text-slate-200 backdrop-blur-sm transition-all hover:border-slate-500 hover:text-white hover:scale-[1.02]"
              >
                Sign in
              </Link>
            </div>

            <p className="mt-5 text-xs sm:text-sm font-medium text-slate-400 drop-shadow">
              Free tier · 3 suppliers · No credit card required
            </p>
          </div>
        </section>

        {/* ── Feature highlights ── */}
        <section className="relative z-10 px-6 pb-24 pt-6 sm:pt-10 text-slate-100">
          <div className="relative mx-auto max-w-5xl">
            <div className="mb-14 text-center">
              <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl lg:text-4xl">
                Everything you need to stay ahead of supply risk
              </h2>
              <p className="mt-3 text-base text-slate-300">
                Built on a transparent AI agent loop — no black boxes.
              </p>
            </div>

            <div className="grid gap-6 sm:grid-cols-3">
              {FEATURES.map(({ icon: Icon, title, body, iconCls, bgCls }) => (
                <div
                  key={title}
                  className="group relative rounded-2xl border border-slate-800/80 bg-slate-950/60 p-6 backdrop-blur-md transition-all duration-300 hover:border-blue-500/50 hover:bg-slate-900/80 hover:shadow-xl hover:shadow-blue-950/30"
                >
                  <div
                    className={`mb-4 flex h-10 w-10 items-center justify-center rounded-xl ${bgCls}`}
                  >
                    <Icon className={`h-5 w-5 ${iconCls}`} />
                  </div>
                  <h3 className="mb-2 text-base font-semibold text-white">
                    {title}
                  </h3>
                  <p className="text-sm leading-relaxed text-slate-300">
                    {body}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Soft bottom fade at the base of the feature highlights section */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 z-[1] h-48 sm:h-64 bg-gradient-to-t from-slate-950 via-slate-950/80 to-transparent"
        />
      </div>

      {/* ── CTA banner ── */}
      <section className="bg-slate-950 px-6 py-20">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Add your first supplier in 60 seconds
          </h2>
          <p className="mt-4 text-slate-400">
            No setup. No credit card. Just a supplier name and a risk score
            waiting in your dashboard.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
            <Link
              href="/signup"
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-7 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-600/30 hover:bg-blue-500 transition-colors"
            >
              Start for free
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/login"
              className="text-sm font-medium text-slate-400 hover:text-white transition-colors"
            >
              Already have an account? Sign in →
            </Link>
          </div>

          {/* Feature checklist */}
          <ul className="mt-8 flex flex-wrap justify-center gap-x-6 gap-y-2">
            {[
              "Free tier — 3 suppliers",
              "Daily AI scans",
              "Email + Slack alerts",
              "No credit card needed",
            ].map((item) => (
              <li
                key={item}
                className="flex items-center gap-1.5 text-sm text-slate-500"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                {item}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ── Footer ── */}
      <footer className="border-t border-slate-800 bg-slate-950 px-6 py-8">
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-3 sm:flex-row">
          <Link href="/" className="flex items-center gap-2">
            <Image
              src="/supplypulse-logo-no-bg.png"
              alt="SupplyPulse"
              width={130}
              height={44}
              className="h-6 w-auto object-contain opacity-90 hover:opacity-100 transition-opacity"
            />
          </Link>
          <p className="text-xs text-slate-500">
            Risk scores are indicators only - not financial, legal, or investment
            advice. Always validate with qualified professionals before acting.
          </p>
          <p className="text-xs text-slate-600">
            © {new Date().getFullYear()} SupplyPulse
          </p>
        </div>
      </footer>

    </div>
  );
}
