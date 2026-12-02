"use client";

/**
 * Cloudflare Turnstile widget for Supabase Auth's CAPTCHA protection.
 *
 * Supabase verifies the token server-side when "Enable CAPTCHA protection"
 * is on (Auth → Bot and Abuse Protection). Tokens are single-use, so forms
 * call ref.reset() after every auth request.
 *
 * Without NEXT_PUBLIC_TURNSTILE_SITE_KEY the widget renders nothing and
 * `captchaEnabled` is false, so local dev works without Cloudflare.
 * Local testing key that always passes: 1x00000000000000000000AA
 */

import { useEffect, useImperativeHandle, useRef, type Ref } from "react";

interface TurnstileApi {
  render(el: HTMLElement, options: Record<string, unknown>): string;
  reset(widgetId?: string): void;
  remove(widgetId: string): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

export const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";
export const captchaEnabled = TURNSTILE_SITE_KEY.length > 0;

export const CAPTCHA_REQUIRED_MESSAGE = "Please complete the security check.";

let scriptPromise: Promise<void> | null = null;

function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      // Created from our own (nonce-trusted) bundle, so the CSP's
      // 'strict-dynamic' allows it without a nonce of its own.
      const script = document.createElement("script");
      script.src = SCRIPT_SRC;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        scriptPromise = null;
        reject(new Error("Turnstile failed to load"));
      };
      document.head.appendChild(script);
    });
  }
  return scriptPromise;
}

export interface TurnstileHandle {
  reset(): void;
}

export default function Turnstile({
  onToken,
  className,
  ref,
}: {
  onToken: (token: string | null) => void;
  className?: string;
  ref?: Ref<TurnstileHandle>;
}) {
  const container = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const callback = useRef(onToken);

  useEffect(() => {
    callback.current = onToken;
  });

  useImperativeHandle(
    ref,
    () => ({
      reset() {
        callback.current(null);
        if (widgetId.current && window.turnstile) {
          window.turnstile.reset(widgetId.current);
        }
      },
    }),
    [],
  );

  useEffect(() => {
    if (!captchaEnabled) return;
    let cancelled = false;

    loadScript()
      .then(() => {
        if (cancelled || !container.current || !window.turnstile) return;
        widgetId.current = window.turnstile.render(container.current, {
          sitekey: TURNSTILE_SITE_KEY,
          theme: "auto",
          callback: (token: string) => callback.current(token),
          "expired-callback": () => callback.current(null),
          "error-callback": () => callback.current(null),
        });
      })
      .catch(() => callback.current(null));

    return () => {
      cancelled = true;
      if (widgetId.current && window.turnstile) {
        window.turnstile.remove(widgetId.current);
      }
      widgetId.current = null;
    };
  }, []);

  if (!captchaEnabled) return null;
  return <div ref={container} className={className} />;
}
