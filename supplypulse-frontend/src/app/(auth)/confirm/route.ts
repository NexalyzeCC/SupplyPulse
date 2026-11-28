import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/safe-redirect";
import { triggerWelcomeEmail } from "@/lib/welcome";

const ALLOWED_TYPES = new Set<EmailOtpType>([
  "email",
  "signup",
  "recovery",
  "email_change",
]);

/**
 * Email-link landing route (token_hash flow). Unlike /callback (PKCE), this
 * works when the link is opened in a different browser or device than the
 * one that requested it. Used by our custom Supabase email templates.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const next = safeNextPath(searchParams.get("next"));

  if (tokenHash && type && ALLOWED_TYPES.has(type)) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });

    if (!error) {
      if (type === "email_change") {
        // With secure email change, the first link returns no session:
        // the other address still has to confirm.
        redirect(`/profile?email_change=${data.session ? "done" : "pending"}`);
      }
      if (type === "email" || type === "signup") {
        // send-welcome dedupes, so a re-clicked link never sends twice.
        await triggerWelcomeEmail(data.session?.access_token, request.nextUrl.origin);
      }
      redirect(next);
    }

    console.error("[auth/confirm] verifyOtp failed:", error.code ?? error.message);
  }

  redirect(
    type === "recovery"
      ? "/forgot-password?error=link_invalid"
      : "/login?error=link_invalid",
  );
}