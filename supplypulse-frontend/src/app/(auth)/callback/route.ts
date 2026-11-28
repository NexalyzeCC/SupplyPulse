import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/safe-redirect";
import { triggerWelcomeEmail } from "@/lib/welcome";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const rawNext = searchParams.get("next");
  const next = safeNextPath(rawNext);

  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      // Signup confirmations arrive without `next`; resets and email
      // changes always set one. send-welcome dedupes, so repeats are harmless.
      if (!rawNext) {
        await triggerWelcomeEmail(data.session?.access_token, origin);
      }
      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  // Something went wrong — send the user to an error state
  return NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
}
