/** Map Supabase Auth error codes to user-facing messages. */
export function authErrorMessage(error: { message: string; code?: string }): string {
  switch (error.code) {
    case "over_email_send_rate_limit":
      return "Too many emails sent. Please wait a few minutes and try again.";
    case "email_not_confirmed":
      return "Please confirm your email address before signing in.";
    case "invalid_credentials":
      return "Incorrect email or password.";
    case "same_password":
      return "Your new password must be different from your current one.";
    case "weak_password":
      return "That password is too weak. Use at least 8 characters.";
    case "email_exists":
      return "That email address is already in use.";
    case "otp_expired":
      return "This link has expired. Please request a new one.";
    default:
      return error.message;
  }
}

/** Messages for `?error=` codes our auth routes redirect with. */
export const AUTH_REDIRECT_ERRORS: Record<string, string> = {
  link_invalid: "That link is invalid or has expired. Please request a new one.",
  auth_callback_failed:
    "We couldn't verify that link. Open it in the same browser you used to sign up, or request a new one.",
};