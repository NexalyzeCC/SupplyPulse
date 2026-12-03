"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Eye, EyeOff } from "lucide-react";
import { AUTH_TEXT_INPUT_CLASS } from "@/lib/auth-field-classes";
import { authErrorMessage } from "@/lib/auth-errors";
import { validatePasswordStrength } from "@/lib/password";
import { getPublicSiteOrigin } from "@/lib/site-origin";
import { createClient } from "@/lib/supabase/client";
import { LEGAL } from "@/lib/legal";
import PasswordStrengthMeter from "@/components/auth/PasswordStrengthMeter";
import ResendConfirmationButton from "@/components/auth/ResendConfirmationButton";
import Turnstile, {
  CAPTCHA_REQUIRED_MESSAGE,
  captchaEnabled,
  type TurnstileHandle,
} from "@/components/auth/Turnstile";

export default function SignupPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [alreadyRegistered, setAlreadyRegistered] = useState(false);
  const [loading, setLoading] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [agreed, setAgreed] = useState(false);
  const captchaRef = useRef<TurnstileHandle>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const validation = validatePasswordStrength(password);
    if (!validation.isValid) {
      setError(validation.errorMessage);
      return;
    }

    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }

    if (!agreed) {
      setError("Please accept the Terms of Service and Privacy Policy to continue.");
      return;
    }

    if (captchaEnabled && !captchaToken) {
      setError(CAPTCHA_REQUIRED_MESSAGE);
      return;
    }

    setLoading(true);
    const supabase = createClient();
    const siteOrigin = getPublicSiteOrigin() || window.location.origin;
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        // Default templates use this (PKCE). Custom templates link to /confirm.
        emailRedirectTo: `${siteOrigin}/callback`,
        captchaToken: captchaToken ?? undefined,
        // Copied into user_profiles with a server-side timestamp by the
        // handle_new_user trigger (migration 0010) as proof of acceptance.
        data: {
          terms_version: LEGAL.termsVersion,
          privacy_version: LEGAL.privacyVersion,
        },
      },
    });
    captchaRef.current?.reset(); // tokens are single-use

    if (error) {
      setError(authErrorMessage(error));
      setLoading(false);
      return;
    }

    // For an email that is already registered and confirmed, Supabase returns
    // success with an obfuscated user whose `identities` array is empty and
    // sends no email. Tell the user instead of showing "check your email".
    // (Unconfirmed accounts come back with identities and get a fresh link.)
    if (data.user && data.user.identities?.length === 0) {
      setAlreadyRegistered(true);
      setLoading(false);
      return;
    }

    setSubmitted(true);
  }

  if (alreadyRegistered) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-lg dark:border-slate-800 dark:bg-slate-900 dark:shadow-black/40">
          <div className="mb-4 text-4xl">👋</div>
          <h1 className="mb-2 text-xl font-bold text-slate-900 dark:text-slate-100">
            You already have an account
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            <span className="font-medium">{email.trim()}</span> is already
            registered. Sign in, or reset your password if you&apos;ve forgotten it.
          </p>
          <div className="mt-6 flex flex-col gap-3">
            <Link
              href="/login"
              className="w-full rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Sign in
            </Link>
            <Link
              href="/forgot-password"
              className="text-sm text-blue-600 hover:underline dark:text-blue-400"
            >
              Forgot password?
            </Link>
          </div>
          <button
            type="button"
            onClick={() => setAlreadyRegistered(false)}
            className="mt-4 text-xs text-slate-500 hover:underline dark:text-slate-400"
          >
            Use a different email
          </button>
        </div>
      </div>
    );
  }

  if (submitted) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-lg dark:border-slate-800 dark:bg-slate-900 dark:shadow-black/40">
          <div className="mb-4 text-4xl">📬</div>
          <h1 className="mb-2 text-xl font-bold text-slate-900 dark:text-slate-100">
            Check your email
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            We sent a confirmation link to{" "}
            <span className="font-medium">{email}</span>. Click it to activate
            your account. You can open it on any device.
          </p>
          <ResendConfirmationButton email={email.trim()} />
          <p className="mt-6 text-sm text-slate-600 dark:text-slate-400">
            Already confirmed?{" "}
            <Link href="/login" className="text-blue-600 hover:underline dark:text-blue-400">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-lg dark:border-slate-800 dark:bg-slate-900 dark:shadow-black/40">
        <h1 className="mb-6 text-2xl font-bold text-slate-900 dark:text-slate-100">
          Create your account
        </h1>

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

          <div>
            <label htmlFor="password" className="block text-sm font-medium text-slate-700 dark:text-slate-300">
              Password
            </label>
            <div className="relative mt-1">
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                required
                minLength={8}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={`${AUTH_TEXT_INPUT_CLASS} mt-0 pr-10`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 transition-colors hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300"
                aria-label={showPassword ? "Hide password" : "Show password"}
                title={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <PasswordStrengthMeter password={password} />
          </div>

          <div>
            <label htmlFor="confirm" className="block text-sm font-medium text-slate-700 dark:text-slate-300">
              Confirm password
            </label>
            <div className="relative mt-1">
              <input
                id="confirm"
                type={showConfirm ? "text" : "password"}
                required
                autoComplete="new-password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                className={`${AUTH_TEXT_INPUT_CLASS} mt-0 pr-10`}
              />
              <button
                type="button"
                onClick={() => setShowConfirm((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 transition-colors hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300"
                aria-label={showConfirm ? "Hide confirm password" : "Show confirm password"}
                title={showConfirm ? "Hide confirm password" : "Show confirm password"}
              >
                {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <label htmlFor="agree" className="flex items-start gap-2 text-sm text-slate-600 dark:text-slate-400">
            <input
              id="agree"
              type="checkbox"
              required
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-blue-600 focus:ring-blue-500 dark:border-slate-600"
            />
            <span>
              I agree to the{" "}
              <Link href="/terms" target="_blank" className="font-medium text-blue-600 hover:underline dark:text-blue-400">
                Terms of Service
              </Link>{" "}
              and{" "}
              <Link href="/privacy" target="_blank" className="font-medium text-blue-600 hover:underline dark:text-blue-400">
                Privacy Policy
              </Link>
              , and understand that scores are AI-generated indicators, not advice.
            </span>
          </label>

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
            {loading ? "Creating account…" : "Create account"}
          </button>
        </form>

        <p className="mt-4 text-center text-sm text-slate-600 dark:text-slate-400">
          Already have an account?{" "}
          <Link href="/login" className="font-medium text-blue-600 hover:underline dark:text-blue-400">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}