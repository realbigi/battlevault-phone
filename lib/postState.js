/*
 * Posting permission lives per DANCER per event (they answer the DM once, it
 * covers all their clips). A clip is postable when EVERY non-label person on it
 * is OK:
 *   - "allowed"    they said yes;
 *   - no answer    and their DM was sent (the clip's sent_to has them): the DM
 *                  says "I'll assume that's okay unless you tell me otherwise"
 *                  — 📝 #29, decided 1 Jan 2027 (DAN-346);
 * and NOT OK when
 *   - "denied"     they said no (a DM screenshot or set by hand) — blocks posting;
 *   - "conditions" yes, but… (their words are the note) — check before posting;
 *   - no answer    and not sent yet.
 * A specific answer always wins over the default.
 *
 * `permissions` is the { dancer_id: "allowed" | "denied" | "conditions" } map
 * from GET /events/{id}/permissions; a dancer absent from it hasn't answered.
 */
export const peopleOf = (f, labelIds) =>
  (f.dancer_ids?.length ? f.dancer_ids : (f.dancer_id ? [f.dancer_id] : []))
    .filter(id => !labelIds.has(id));

const sentTo = (f, id) => (f.sent_to || []).includes(id);

/** This person is OK with this clip being posted: a yes, or sent and no answer. */
export const personOk = (f, id, permissions) =>
  permissions[id] === "allowed" || (!permissions[id] && sentTo(f, id));

/** OK only because nobody said no after the DM ("assume yes") — not a real yes. */
export const personOkByDefault = (f, id, permissions) => !permissions[id] && sentTo(f, id);

// Every person is OK → the clip may be posted.
export const clipAllowed = (f, permissions, labelIds) => {
  const people = peopleOf(f, labelIds);
  return people.length > 0 && people.every(id => personOk(f, id, permissions));
};

// Any person said no → a definite block, not just "waiting".
export const clipDenied = (f, permissions, labelIds) =>
  peopleOf(f, labelIds).some(id => permissions[id] === "denied");

// Someone said yes with conditions → look at their words before posting.
export const clipConditions = (f, permissions, labelIds) =>
  !clipDenied(f, permissions, labelIds) && peopleOf(f, labelIds).some(id => permissions[id] === "conditions");

// Not OK yet (DM not sent, or conditions), nobody has said no.
export const clipPending = (f, permissions, labelIds) =>
  !clipAllowed(f, permissions, labelIds) && !clipDenied(f, permissions, labelIds)
  && peopleOf(f, labelIds).length > 0;

/** Who blocks or holds up this clip, for a warning: [{ id, why: "no" | "conditions" }]. */
export const postBlockers = (f, permissions, labelIds) =>
  peopleOf(f, labelIds).filter(id => permissions[id] === "denied" || permissions[id] === "conditions")
    .map(id => ({ id, why: permissions[id] === "denied" ? "no" : "conditions" }));

/*
 * 💬 The Feedback step's list (laptop 7 · Feedback and the phone's 💬 Feedback):
 * one entry per person with clips in the event (labels left out), with
 *   k     their answer, or "default" (DM sent, no answer = OK, 📝 #29) / "waiting" (not sent yet)
 *   count their clips, sent whether a DM went out
 * sorted: the work first (not sent, conditions), then no, then OK; name tiebreak.
 * `files` need dancer_ids (or dancer_id) and sent_to; `byId(id)` gives the person.
 */
export const FEEDBACK_RANK = { waiting: 0, conditions: 1, denied: 2, default: 3, allowed: 4 };

export function feedbackGroups(files, permissions, labelIds, byId) {
  const m = new Map();
  for (const f of files || []) {
    for (const id of peopleOf(f, labelIds)) {
      if (!m.has(id)) m.set(id, { count: 0, sent: false });
      const g = m.get(id);
      g.count++; g.sent = g.sent || sentTo(f, id);
    }
  }
  return [...m.entries()]
    .map(([id, g]) => ({ id, dancer: byId(id), count: g.count, sent: g.sent,
                         k: permissions[id] || (g.sent ? "default" : "waiting") }))
    .filter(g => g.dancer)
    .sort((a, b) => FEEDBACK_RANK[a.k] - FEEDBACK_RANK[b.k] || (a.dancer.name || "").localeCompare(b.dancer.name || ""));
}

/** The Feedback badge: people with nothing to go on yet — not sent, or yes-with-conditions. */
export const feedbackBadge = groups => groups.filter(g => g.k === "waiting" || g.k === "conditions").length;

/** Counts per answer for the header tags. */
export function feedbackCounts(groups) {
  const c = { allowed: 0, default: 0, waiting: 0, conditions: 0, denied: 0 };
  for (const g of groups) c[g.k]++;
  return c;
}
