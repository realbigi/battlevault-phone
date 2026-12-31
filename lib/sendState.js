/*
 * "Still to send" — ONE rule, used by the Send step's ✓, the Events list's
 * 📤 badge and Contacts' "📤 Send all" (app note 21, 29 Dec 2026).
 *
 * Someone is still to send when I can message them myself (a real person, not
 * an Unknown, with an Instagram or WhatsApp whose DMs are open) and at least
 * one clip they are on hasn't been marked sent to them.
 *
 * Why it matters after Done: an Unknown #n has no contact, so a Done event is
 * "all sent". Identify them later (name + @handle) and they become reachable →
 * the event shows "📤 1 to send" again, without undoing Done for anyone else.
 */
export const personIdsOf = f =>
  f.dancer_ids?.length ? f.dancer_ids : (f.dancer_id ? [f.dancer_id] : []);

/** Can I message them directly? (same as "reachable" in Send) */
export const canMessage = d =>
  !!d && !d.is_placeholder && !d.is_label && d.type !== "label" && !!(d.ig || d.wa) && !d.dm_closed;

/** person id → their clips not sent to them yet, for everyone I can message.
 *  `files` = the clips to look at (references already left out by the caller). */
export function toSendPeople(files, dancers) {
  const byId = new Map((dancers || []).map(d => [d.id, d]));
  const out = new Map();
  for (const f of files || []) {
    if (f.ref_folder) continue;
    for (const id of personIdsOf(f)) {
      if ((f.sent_to || []).includes(id) || !canMessage(byId.get(id))) continue;
      if (!out.has(id)) out.set(id, []);
      out.get(id).push(f);
    }
  }
  return out;
}
