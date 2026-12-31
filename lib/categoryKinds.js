// Pure (no React, no API) so tests/js can run it. Moved out of NotesMode.jsx.
// The event role ids, in caption order — same as _EVENT_ROLE_KEYS in main.py.
export const ROLE_IDS = ["dj", "host", "judge", "organiser", "brains", "teacher"];

/*
 * 🎭 KINDS (DAN-304) — a festival has a workshop, a cypher, a pre-party and a
 * battle; each needs other people. Same table as CATEGORY_KINDS in main.py.
 * Only "required" roles show as missing; any role can stay empty.
 */
export const CATEGORY_KINDS = {
  battle:   { label: "⚔ Battle",   required: ["organiser", "host", "dj", "judge"], suggested: ["brains"] },
  cypher:   { label: "🔄 Cypher",   required: [], suggested: ["dj", "host", "organiser"] },
  workshop: { label: "🎓 Workshop", required: ["teacher"], suggested: ["organiser"] },
  party:    { label: "🎉 Party",    required: ["dj"], suggested: ["organiser", "host"] },
  showcase: { label: "✨ Showcase", required: [], suggested: ["host", "dj", "organiser", "judge"] },
  other:    { label: "• Other",    required: [], suggested: ["organiser", "host", "dj", "judge"] },  // judge demos, vibes …
};
const KIND_GUESS = [
  ["workshop", /workshop|class|lesson|masterclass|lecture|kurs/],
  ["party", /party|social|after ?show|clubbing/],
  ["cypher", /cypher|cipher|\bjam\b|session|open floor|circle/],
  ["showcase", /showcase|exhibition|\bshow\b|performance|demo/],
  ["battle", /battle|\d\s*(vs|v|on)\s*\d|top ?\d|crew|final|prelim|preselection|qualif|kids|bboy|bgirl|popping|locking|hip ?hop|house|krump|waack|break/],
];
export function guessKind(name) {
  const n = (name || "").toLowerCase();
  return (KIND_GUESS.find(([, rx]) => rx.test(n)) || ["other"])[0];
}
export const kindOf = c => CATEGORY_KINDS[c?.kind] ? c.kind : (c?.kind_guess || guessKind(c?.name));
/** The roles one category ends up with: its own, else the event-wide ones that fit its kind. */
export function categoryRoles(eventRoles, c) {
  const kd = CATEGORY_KINDS[kindOf(c)];
  const own = c?.roles || {};
  const out = {};
  for (const id of ROLE_IDS) {
    if (id in own) out[id] = own[id] || [];
    else if (kd.required.includes(id) || kd.suggested.includes(id)) out[id] = (eventRoles || {})[id] || [];
  }
  return out;
}
