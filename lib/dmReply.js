/*
 * 💬 DM replies → Feedback (DAN-346): ONE place for what the answers are and
 * what a tap does, used by the laptop's 💬 Replies (components/DmReplies.jsx)
 * and the phone (phone-app/lib/ is a copy, made by tools/phone_lib.mjs and
 * checked by tests/js/dmMessage.test.mjs). Pure: no React, no API.
 *
 * The laptop reads the screenshot (dm_replies.py) and sends each queue entry:
 *   { id, state: open|applied|skipped, answer, guess, sure, quote, person, event,
 *     events, how, perm, clips, todo: [{ k, t: person|send|answer, h, done }] }
 */

// 1–5 on the laptop's keyboard pick the answer; Enter saves it.
export const DM_ANSWERS = [
  { k: "ok", icon: "✓", label: "May post", key: "1" },
  { k: "no", icon: "✗", label: "Don't post", key: "2" },
  { k: "changes", icon: "✎", label: "Wants changes", key: "3" },
  { k: "thanks", icon: "🙏", label: "Just thanks", key: "4" },
  { k: "question", icon: "❓", label: "Question", key: "5" },
];
export const dmAnswer = k => DM_ANSWERS.find(a => a.k === k) || null;

/** ok / no / changes become the Feedback step's answer (allowed / denied / conditions). */
export const dmNeedsWho = k => k === "ok" || k === "no" || k === "changes";

/** What the Feedback step will show after the tap. */
export const dmEffect = k => k === "ok" ? "✓ allowed in Feedback" : k === "no" ? "✗ not allowed in Feedback"
  : k === "changes" ? "✎ yes with conditions in Feedback" : "kept as their reply";

/** How the event was found — the last one is a guess worth a look. */
export const DM_HOW = {
  link: "the link in your DM",
  name: "the event named in your DM",
  last: "their latest event — check it",
};

/** Can it be saved as it stands (one tap)? */
export function dmReady(it, answer = it?.answer, person = it?.person, event = it?.event) {
  if (!answer) return false;
  return !dmNeedsWho(answer) || !!(person && event);
}

/** Open entries, with taps still on their way (the phone's queue) taken off. */
export function dmOpen(items, pending = []) {
  const last = {};                      // the newest tap per screenshot wins (save, ↩, save again)
  for (const o of pending) if ((o.op === "dm_reply" || o.op === "dm_skip") && o.shot) last[o.shot] = o;
  return (items || []).filter(it => {
    const o = last[it.id];
    return o ? o.op === "dm_reply" && !o.answer : it.state === "open";
  });
}

/** To-dos not ticked off (here or in a tap still on its way). */
export function dmTodos(it, pending = []) {
  const ticked = new Set(pending.filter(o => o.op === "dm_todo" && o.shot === it.id && o.done !== false).map(o => o.key));
  return (it.todo || []).filter(t => !t.done && !ticked.has(t.k));
}

/** One line for a list: "✓ May post · Mira · Winter Jam". */
export function dmLine(it, answer = it?.answer) {
  const a = dmAnswer(answer);
  return [a ? `${a.icon} ${a.label}` : "💬 reply", it?.person?.name || it?.header?.[0] || "who?",
          it?.event?.name || ""].filter(Boolean).join(" · ");
}
