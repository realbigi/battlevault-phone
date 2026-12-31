/*
 * Shared rules for "where is this clip in the workflow".
 *
 * Category and round are both just structure — either one is enough to say a
 * clip has been placed. A clip filed straight into a category with no round
 * (Vibes, judge demos, anything not part of a bracket) is SORTED; it must not
 * stay in the sorting queue. These live in one place because the rule was
 * previously duplicated as `!f.round` across SortMode, Workspace and DoneMode,
 * which is exactly how they drift apart.
 */

/**
 * Reference material, not footage: a photographed name sheet or an Instagram
 * screenshot collected at the event. These live in <event>/names|screenshots/
 * and are kept out of the clip workflow completely — they must never be
 * watermarked, named or sent to a dancer.
 */
export const isReference = (f) => !!f.ref_folder;

/** Placed into a category and/or a round, kept at root on purpose, or shelved
 * as reference. `kept` clips have no category/round but were deliberately left
 * in the original-folder root, so they must leave the sorting queue too. */
export const isSorted = (f) => !!(f.round || f.category || f.kept || f.ref_folder);

/** Still waiting in the sorting queue. */
export const isUnsorted = (f) => !isSorted(f);

/** Has a dancer assigned or a user-given filename. */
// An old event's clip (legacy_name) still carries the filename it was
// delivered under — that's a proposal to check, not a confirmed name.
export const isNamed = (f) => !!(f.dancer_ids?.length || (f.renamed_to && !f.legacy_name));

/**
 * Sorted but nobody assigned yet — the Name pass's work list. Reference
 * material is excluded: a name sheet counts as placed, but nobody names it.
 */
export const needsName = (f) => isSorted(f) && !isNamed(f) && !isReference(f);

/** Human label for where a clip sits: "1vs1 / Top 8", "Vibes", "Top 8". */
export const placementLabel = (f) =>
  [f.category, f.round].filter(Boolean).join(" / ") || (f.kept ? "kept" : "unsorted");

/**
 * Watermarking is per-event. `watermark_enabled === false` means the event is
 * delivered UNwatermarked — no watermarked copy is ever made and the original
 * is what gets shared/sent/posted. Anything else (incl. undefined for events
 * created before this setting existed) means the event is watermarked.
 */
export const eventWatermarks = (event) => event?.watermark_enabled !== false;

/** This FILE gets a watermark: the event watermarks, it isn't reference material
 * (names / screenshots / setups) and its category isn't switched to 🚫 no
 * watermark (DAN-301 — e.g. workshop photos that stay as they are). */
export const fileWatermarks = (f, event) => {
  if (!eventWatermarks(event) || f?.ref_folder) return false;
  const cat = (f?.category || "").trim().toLowerCase();
  return !cat || !(Array.isArray(event?.categories) ? event.categories : []).some(c => c?.watermark === false
    && (c.name || "").trim().toLowerCase() === cat);
};

/** The file that gets delivered/posted for a clip: the watermarked render for
 * a normal event. On a no-watermark event it's the original by default — but a
 * clip you watermarked on purpose (the 💧 button still works) wins, so you can
 * opt individual clips into a watermark without flipping the whole event.
 * An APPROVED vertical crop (DAN-166) is the preferred deliverable — the
 * social-media cut — and wins over the horizontal render. */
export const deliverPath = (f, event) => {
  if (f.watermarked_vertical_path && f.vertical_approved) return f.watermarked_vertical_path;
  return fileWatermarks(f, event) ? f.watermarked_path : (f.watermarked_path || f.original_path);
};

/** Ready to link/send/post: the deliverable file exists AND — for a watermarked
 * event — has been APPROVED in Check (the quality gate, DAN-166). An approved
 * vertical crop is itself deliverable regardless of the horizontal's approval.
 * A no-watermark event has no Check pass, so there's no approval gate there. */
export const isDeliverable = (f, event) => {
  if (f.watermarked_vertical_path && f.vertical_approved) return true;
  // No manual approval any more (Check step removed, Dec 2026) — a bad render
  // is caught by the automatic length check (check_status) instead.
  return !!(fileWatermarks(f, event) ? f.watermarked_path : (f.watermarked_path || f.original_path));
};

/** Has a watermarked render (horizontal or vertical) that isn't yet approved —
 * blocks sending until you okay something in Check. */
export const needsApproval = () => false;   // Check step removed — nothing waits on approval
