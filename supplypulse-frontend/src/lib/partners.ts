/**
 * Design-partner programme facts for the public /partners page (build plan,
 * Track 2). Contact details come from env so no placeholder ships:
 *   NEXT_PUBLIC_PARTNERS_EMAIL     — defaults to support@supplypulse.online
 *   NEXT_PUBLIC_PARTNERS_WHATSAPP  — international digits, e.g. 94771234567;
 *                                    the WhatsApp button is hidden until set.
 */

export const PARTNER_PROGRAMME = {
  /** Last day of free partner access (also what grant-plan.js is given). */
  accessUntil: "15 April 2027",
  planName:    "Teams",
  seats:       8,
};

export function partnerEmail(): string {
  return process.env.NEXT_PUBLIC_PARTNERS_EMAIL || "support@supplypulse.online";
}

/** wa.me link, or null when no number is configured. */
export function partnerWhatsAppUrl(): string | null {
  const digits = (process.env.NEXT_PUBLIC_PARTNERS_WHATSAPP ?? "").replace(/\D/g, "");
  if (digits.length < 8) return null;
  const text = encodeURIComponent("Hi, I'd like to know more about the SupplyPulse design partner programme.");
  return `https://wa.me/${digits}?text=${text}`;
}
