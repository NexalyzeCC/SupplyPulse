/**
 * Action log helpers (supplier_actions, migration 0016 — append-only).
 */

/** Actions a user can record on a finding. */
const USER_ACTIONS = ["reviewed", "no_action", "action_taken", "escalated", "resolved"];

const ACTION_LABELS = {
  reviewed:        "Reviewed",
  no_action:       "No action needed",
  action_taken:    "Action taken",
  escalated:       "Escalated",
  resolved:        "Resolved",
  match_confirmed: "Watchlist match confirmed",
  match_dismissed: "Watchlist match dismissed",
};

/** Inserts one action row. Throws on a database error. */
async function recordAction(supabase, row) {
  const { data, error } = await supabase
    .from("supplier_actions")
    .insert({
      user_id: row.userId,
      supplier_id: row.supplierId,
      supplier_name: row.supplierName,
      subject_type: row.subjectType,
      subject_id: row.subjectId ?? null,
      subject_label: row.subjectLabel ? String(row.subjectLabel).slice(0, 300) : null,
      action: row.action,
      note: row.note ? String(row.note).slice(0, 2000) : null,
      actor_name: String(row.actorName).slice(0, 100),
    })
    .select("id, supplier_id, supplier_name, subject_type, subject_id, subject_label, action, note, actor_name, created_at")
    .single();
  if (error) throw error;
  return data;
}

module.exports = { USER_ACTIONS, ACTION_LABELS, recordAction };
