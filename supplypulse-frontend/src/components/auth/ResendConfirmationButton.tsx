"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { getPublicSiteOrigin } from "@/lib/site-origin";
import { authErrorMessage } from "@/lib/auth-errors";
import Turnstile, {
  CAPTCHA_REQUIRED_MESSAGE,
  captchaEnabled,
  type TurnstileHandle,
} from "@/components/auth/Turnstile";

const COOLDOWN_SECONDS = 60;

export default function ResendConfirmationButton({ email }: { email: string }) {
  const [cooldown, setCooldown] = useState(0);
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const captchaRef = useRef<TurnstileHandle>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  async function resend() {
    if (!email || sending || cooldown > 0) return;
    if (captchaEnabled && !captchaToken) {
      setStatus({ ok: false, text: CAPTCHA_REQUIRED_MESSAGE });
      return;
    }
    setSending(true);
    setStatus(null);

    const supabase = createClient();
    const origin = getPublicSiteOrigin() || window.location.origin;
    const { error } = await supabase.auth.resend({
      type: "signup",
      email,
      options: {
        emailRedirectTo: `${origin}/callback`,
        captchaToken: captchaToken ?? undefined,
      },
    });
    captchaRef.current?.reset(); // tokens are single-use

    setSending(false);
    if (error) {
      setStatus({ ok: false, text: authErrorMessage(error) });
      return;
    }
    setStatus({ ok: true, text: "Sent. Check your inbox and spam folder." });
    setCooldown(COOLDOWN_SECONDS);
  }

  return (
    <div className="mt-4 space-y-2">
      <Turnstile ref={captchaRef} onToken={setCaptchaToken} />
      <button
        type="button"
        onClick={resend}
        disabled={sending || cooldown > 0}
        className="text-sm font-medium text-blue-600 hover:underline disabled:cursor-not-allowed disabled:text-slate-400 disabled:no-underline dark:text-blue-400"
      >
        {sending
          ? "Sending…"
          : cooldown > 0
            ? `Resend confirmation email (${cooldown}s)`
            : "Resend confirmation email"}
      </button>
      {status && (
        <p
          className={
            status.ok
              ? "text-xs text-emerald-600 dark:text-emerald-400"
              : "text-xs text-red-600 dark:text-red-400"
          }
        >
          {status.text}
        </p>
      )}
    </div>
  );
}