"use client";

import { Suspense, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AUTH_TEXT_INPUT_CLASS } from "@/lib/auth-field-classes";
import { AUTH_REDIRECT_ERRORS, authErrorMessage } from "@/lib/auth-errors";
import { getPublicSiteOrigin } from "@/lib/site-origin";
import { createClient } from "@/lib/supabase/client";
import Turnstile, {
  CAPTCHA_REQUIRED_MESSAGE,
  captchaEnabled,
  type TurnstileHandle,
} from "@/components/auth/Turnstile";

function ForgotPasswordForm() {
  const searchParams = useSearchParams();
  const linkError = AUTH_REDIRECT_ERRORS[searchParams.get("error") ?? ""] ?? null;

  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(linkError);
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const captchaRef = useRef<TurnstileHandle>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (captchaEnabled && !captchaToken) {
      setError(CAPTCHA_REQUIRED_MESSAGE);
      return;
    }

    setLoading(true);

    const supabase = createClient();
    const origin = getPublicSiteOrigin() || window.location.origin;
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      // Default template uses this (PKCE). Custom template links to /confirm.
      redirectTo: `${origin}/callback?next=/reset-password`,
      captchaToken: captchaToken ?? undefined,
    });
    captchaRef.current?.reset(); // tokens are single-use

    setLoading(false);
    // Only surface rate limiting, so the form never reveals whether an account exists.
    if (error && error.code === "over_email_send_rate_limit") {
      setError(authErrorMessage(error));
      return;
    }
    if (error) console.error("[forgot-password]", error.message);
    setSent(true);
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-lg dark:border-slate-800 dark:bg-slate-900 dark:shadow-black/40">
        {sent ? (
          <div className="text-center">
            <div className="mb-4 text-4xl">📬</div>
            <h1 className="mb-2 text-xl font-bold text-slate-900 dark:text-slate-100">
              Check your email
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              If an account exists for <span className="font-medium">{email}</span>,
              we sent a link to reset your password. It expires in 1 hour.
            </p>
          </div>
        ) : (
          <>
            <h1 className="mb-2 text-2xl font-bold text-slate-900 dark:text-slate-100">
              Reset your password
            </h1>
            <p className="mb-6 text-sm text-slate-600 dark:text-slate-400">
              Enter your account email and we&apos;ll send you a reset link.
            </p>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="email" className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                  Email
                </label>
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={AUTH_TEXT_INPUT_CLASS}
                />
              </div>

              <Turnstile ref={captchaRef} onToken={setCaptchaToken} />

              {error && (
                <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600 dark:border-red-900/50 dark:bg-red-950/35 dark:text-red-300">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {loading ? "Sending…" : "Send reset link"}
              </button>
            </form>
          </>
        )}

        <p className="mt-6 text-center text-sm text-slate-600 dark:text-slate-400">
          <Link href="/login" className="font-medium text-blue-600 hover:underline dark:text-blue-400">
            Back to sign in
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function ForgotPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950" />
      }
    >
      <ForgotPasswordForm />
    </Suspense>
  );
}