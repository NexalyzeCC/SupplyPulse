/**
 * Zod schemas for request bodies. Used with parseJsonBody() from lib/http.js.
 * Unknown keys are stripped (zod's default), so clients can't smuggle extra
 * columns such as user_id or verified_at into inserts.
 *
 * Sanitisation of the accepted strings (prompt-injection defence, Slack host
 * allowlist) still happens in the handlers via lib/sanitize.js.
 */

const { z } = require("zod");
const { UUID_RE } = require("./http");

const Id = z.string().regex(UUID_RE, "must be a valid id");

const OptionalText = z.string().max(200).nullable().optional();
const Criticality = z.enum(["low", "medium", "high", "critical"], {
  error: "must be low, medium, high, or critical",
});
const Threshold = z
  .number({ error: "must be a number between 0 and 100" })
  .int("must be a whole number")
  .min(0, "must be between 0 and 100")
  .max(100, "must be between 0 and 100");
const SlackWebhookInput = z.string().max(500).nullable().optional();

const SupplierFields = {
  name: z.string({ error: "is required" }).trim().min(1, "is required").max(200),
  country: OptionalText,
  category: OptionalText,
  criticality: Criticality.optional(),
  alert_threshold: Threshold.optional(),
  slack_webhook: SlackWebhookInput,
};

const SupplierCreate = z.object(SupplierFields);

const SupplierUpdate = z.object({
  supplierId: Id,
  ...SupplierFields,
  name: SupplierFields.name.optional(),
});

const ScoreSupplier = z.object({
  supplierId: Id,
  forceRefresh: z.boolean().optional(),
});

// ~200 rows of name/country/category/criticality/threshold fit easily.
const MAX_IMPORT_CSV_CHARS = 128 * 1024;

const SupplierImport = z.object({
  csv: z.string({ error: "is required" }).min(1, "is required").max(MAX_IMPORT_CSV_CHARS, "is too large (max 128 KB)"),
  dryRun: z.boolean({ error: "must be true or false" }).optional(),
});

const ActorName = z.string({ error: "is required" }).trim().min(1, "is required").max(100);
const ActionNote = z.string().trim().max(2000).nullable().optional();

const ActionCreate = z.object({
  supplierId: Id,
  subjectType: z.enum(["signal", "screening_match", "supplier"], { error: "must be signal, screening_match or supplier" }),
  subjectId: Id.nullable().optional(),
  action: z.enum(["reviewed", "no_action", "action_taken", "escalated", "resolved"], {
    error: "must be reviewed, no_action, action_taken, escalated or resolved",
  }),
  note: ActionNote,
  actorName: ActorName,
});

const MatchReview = z.object({
  matchId: Id,
  decision: z.enum(["confirmed", "dismissed"], { error: "must be confirmed or dismissed" }),
  note: ActionNote,
  actorName: ActorName,
});

const RecipientCreate = z.object({
  channel: z.enum(["email", "slack"], { error: "must be email or slack" }),
  destination: z.string({ error: "is required" }).trim().min(1, "is required").max(500),
  supplier_id: Id.nullable().optional(),
});

const RecipientResend = z.object({
  action: z.literal("resend_verification"),
  id: Id,
});

const RecipientToggle = z.object({
  id: Id,
  enabled: z.boolean({ error: "must be true or false" }),
});

module.exports = {
  Id,
  SupplierCreate,
  SupplierUpdate,
  ScoreSupplier,
  SupplierImport,
  MAX_IMPORT_CSV_CHARS,
  ActionCreate,
  MatchReview,
  RecipientCreate,
  RecipientResend,
  RecipientToggle,
};
