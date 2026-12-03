/**
 * Single source for the facts the legal pages depend on.
 *
 * DRAFT: every "[…]" value is a placeholder to fill in once the company is
 * registered, and the pages must be reviewed by a Sri Lankan lawyer before
 * isDraft is set to false. tests/legal.test.ts fails if isDraft is false
 * while any placeholder remains.
 */

export interface SubProcessor {
  name: string;
  purpose: string;
  location: string;
}

export const LEGAL = {
  /** Shows the "Draft — pending legal review" banner on every legal page. */
  isDraft: true,

  companyName:    "[COMPANY LEGAL NAME] (Private) Limited",
  tradingName:    "SupplyPulse",
  registrationNo: "[COMPANY REGISTRATION NUMBER]",
  address:        "[REGISTERED ADDRESS], Sri Lanka",
  website:        "https://supplypulse.online",

  supportEmail:  "[SUPPORT EMAIL]",
  privacyEmail:  "[PRIVACY EMAIL]",
  disputesEmail: "[DISPUTES EMAIL]",
  /** Already published in public/.well-known/security.txt. */
  securityEmail: "security@supplypulse.online",

  effectiveDate: "[EFFECTIVE DATE]",
  governingLaw:  "the laws of the Democratic Socialist Republic of Sri Lanka",
  courts:        "the courts of [CITY], Sri Lanka",

  /** Business days to acknowledge a supplier correction request. */
  disputeResponseDays: 10,
  /** How long operational email logs are kept. */
  emailLogRetentionDays: "[N]",
  /** How long database backups can retain deleted data. */
  backupRetentionDays: "[N]",
  databaseRegion: "[DATABASE REGION]",

  /** Stored on signup (user_profiles.terms_version) as proof of acceptance. */
  termsVersion:   "2026-12-draft",
  privacyVersion: "2026-12-draft",
} as const;

export const SUB_PROCESSORS: SubProcessor[] = [
  { name: "Supabase",             purpose: "Database, authentication and account storage", location: LEGAL.databaseRegion },
  { name: "Netlify",              purpose: "Website and API hosting",                      location: "United States / global edge" },
  { name: "OpenAI",               purpose: "AI analysis of public search results",          location: "United States" },
  { name: "Google (Gemini API)",  purpose: "Alternative AI provider, only if enabled",      location: "United States" },
  { name: "Tavily",               purpose: "Web and news search",                          location: "United States" },
  { name: "Serper",               purpose: "Backup web search",                            location: "United States" },
  { name: "Resend",               purpose: "Transactional email (alerts, digests, account mail)", location: "United States" },
  { name: "Stripe",               purpose: "Payments and billing (we never see full card numbers)", location: "United States" },
  { name: "Sentry",               purpose: "Error monitoring",                              location: "United States" },
  { name: "Cloudflare Turnstile", purpose: "Bot protection on sign-up and sign-in forms",   location: "Global" },
];

const PLACEHOLDER = /\[[A-Z][A-Z0-9 ]*\]/;

/** True if a value (or anything nested in it) still contains a "[PLACEHOLDER]". */
export function hasPlaceholders(value: unknown): boolean {
  if (typeof value === "string") return PLACEHOLDER.test(value);
  if (Array.isArray(value)) return value.some(hasPlaceholders);
  if (value && typeof value === "object") return Object.values(value).some(hasPlaceholders);
  return false;
}
