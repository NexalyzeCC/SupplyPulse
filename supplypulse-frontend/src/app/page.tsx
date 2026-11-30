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
  ChevronDown,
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
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-3.5 sm:py-4">
          <Link href="/" className="flex items-center shrink-0">
            <Image
              src="/supplypulse-logo-no-bg.png"
              alt="SupplyPulse"
              width={180}
              height={54}
              priority
              className="h-10 sm:h-11 w-auto object-contain transition-transform hover:scale-[1.02]"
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

      {/* ── Hero (Full Initial Screen) ── */}
      <section className="relative flex min-h-screen min-h-[100dvh] w-full flex-col items-center justify-center overflow-hidden bg-slate-950 px-6 pt-24 pb-16 text-center sm:pt-28 sm:pb-20">
        {/* Animated Gradient Waves Background covering the full initial viewport */}
        <div className="absolute inset-0 z-0">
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

        {/* Soft bottom feather fade at the base of the initial screen */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 z-[1] h-28 bg-gradient-to-t from-slate-950 via-slate-950/50 to-transparent"
        />

        <div className="relative z-10 mx-auto max-w-3xl">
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

        {/* Subtle scroll down indicator */}
        <div className="pointer-events-none absolute bottom-5 left-1/2 z-10 -translate-x-1/2 flex flex-col items-center gap-1 opacity-70">
          <ChevronDown className="h-5 w-5 text-slate-400 animate-bounce" />
        </div>
      </section>

      {/* ── Smooth Section Divider ── */}
      <div className="relative z-20 w-full overflow-hidden bg-slate-950">
        {/* Soft radial ambient glow */}
        <div className="pointer-events-none absolute left-1/2 -top-12 h-24 w-3/4 max-w-4xl -translate-x-1/2 bg-blue-500/20 blur-3xl" />
        {/* Sleek tapered border line */}
        <div className="mx-auto h-px w-full max-w-6xl bg-gradient-to-r from-transparent via-blue-500/50 via-sky-400/30 to-transparent" />
      </div>

      {/* ── Feature highlights ── */}
      <section className="relative bg-slate-950 px-6 py-24">
        <div className="mx-auto max-w-5xl">
          <div className="mb-14 text-center">
            <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Everything you need to stay ahead of supply risk
            </h2>
            <p className="mt-3 text-slate-400">
              Built on a transparent AI agent loop — no black boxes.
            </p>
          </div>

          <div className="grid gap-6 sm:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, body, iconCls, bgCls }) => (
              <div
                key={title}
                className="rounded-2xl border border-slate-800/80 bg-slate-900/50 p-6 backdrop-blur-sm transition-all duration-300 hover:-translate-y-1 hover:border-slate-700 hover:bg-slate-900/80 hover:shadow-xl hover:shadow-blue-950/20"
              >
                <div
                  className={`mb-4 flex h-10 w-10 items-center justify-center rounded-xl ${bgCls}`}
                >
                  <Icon className={`h-5 w-5 ${iconCls}`} />
                </div>
                <h3 className="mb-2 text-base font-semibold text-white">
                  {title}
                </h3>
                <p className="text-sm leading-7 text-slate-400">
                  {body}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Smooth Divider before CTA ── */}
      <div className="relative z-20 w-full overflow-hidden bg-slate-950">
        <div className="mx-auto h-px w-full max-w-5xl bg-gradient-to-r from-transparent via-slate-800 to-transparent" />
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
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-4 sm:flex-row">
          <Link href="/" className="flex items-center shrink-0">
            <Image
              src="/supplypulse-logo-no-bg.png"
              alt="SupplyPulse"
              width={160}
              height={48}
              className="h-8 sm:h-9 w-auto object-contain opacity-90 hover:opacity-100 transition-opacity"
            />
          </Link>
          <p className="text-xs text-slate-500 text-center sm:text-left max-w-md">
            Risk scores are indicators only - not financial, legal, or investment
            advice. Always validate with qualified professionals before acting.
          </p>
          <div className="flex flex-col items-center sm:items-end gap-1 text-xs shrink-0">
            <p className="text-slate-600">
              © {new Date().getFullYear()} SupplyPulse
            </p>
            <p className="text-slate-500">
              Developed by{" "}
              <a
                href="https://nexalyze-web.vercel.app/"
                target="_blank"
                rel="noopener noreferrer"
                className="text-slate-400 hover:text-white underline underline-offset-2 transition-colors"
              >
                Nexalyze
              </a>
            </p>
          </div>
        </div>
      </footer>

    </div>
  );
}
