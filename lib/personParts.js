import { categoryRoles } from "./categoryKinds.js";
import { cleanHandle } from "./captionCredits.js";

/*
 * 🎭 What was this person in each part of the event? (app note 9)
 * A role set at the top of Roles — "C.I is a judge in 1vs1 HipHop" — counts
 * for their clips of that part; everywhere else they're what the list below
 * says (people_roles, Dancer by default). So someone can judge HipHop and
 * dance Openstyles, and still get ONE message:
 *   Judging · 1vs1 HipHop: 4 clips
 *   Dancing · Openstyles: 2 clips
 * Pure — no React, no API — so tests/js can run it. The caption does the same
 * on the server (_caption_roles: someone credited with a role isn't a dancer).
 */

// Roles that mean "in this part they did THIS, not dance" — in this order when
// one person is in two lists. Organiser / brains behind don't count: they often
// dance in their own event. Same list as _NOT_DANCING_ROLES in main.py.
const PRIORITY = ["judge", "dj", "host", "teacher"];

export const ROLE_DOING = {
  dancer: "Dancing", judge: "Judging", dj: "DJing", host: "Hosting", teacher: "Teaching",
  organiser: "Organising", brains: "Brains behind", photographer: "Shooting", other: "Other",
};

const lc = s => cleanHandle(String(s || "")).toLowerCase();

/** Is this role entry (a person's id or an "@handle") this person? */
export function isPerson(entry, d) {
  const x = String(entry || "");
  if (!d || !x) return false;
  if (x === d.id) return true;
  return x.startsWith("@") && !!d.ig && lc(x) === lc(d.ig);
}

const findCat = (event, name) => {
  const n = String(name || "").trim().toLowerCase();
  return n ? (event?.categories || []).find(c => (c?.name || "").trim().toLowerCase() === n) || null : null;
};

/** The role a person had in one part (category name, or "" for clips without one). */
export function roleInPart(event, category, d) {
  const c = findCat(event, category);
  const roles = c ? categoryRoles(event?.event_roles, c) : (event?.event_roles || {});
  for (const k of PRIORITY) if ((roles[k] || []).some(x => isPerson(x, d))) return k;
  return (event?.people_roles || {})[d?.id] || "dancer";
}

/** Was this role set at the top (per part / event-wide), not by the list below? */
export function roleFromTop(event, category, d) {
  const c = findCat(event, category);
  const roles = c ? categoryRoles(event?.event_roles, c) : (event?.event_roles || {});
  return PRIORITY.some(k => (roles[k] || []).some(x => isPerson(x, d)));
}

const idsOf = f => (f?.dancer_ids?.length ? f.dancer_ids : (f?.dancer_id ? [f.dancer_id] : []));

/**
 * [{category, role, fromTop, files}] — the person's clips per part, in the
 * event's category order (clips without a category last). Pass `mine` when the
 * person's clips are already picked (Send has them per person).
 */
export function personParts(event, files, d, mine) {
  const own = mine || (files || []).filter(f => idsOf(f).includes(d?.id));
  const order = (event?.categories || []).map(c => (c?.name || "").trim().toLowerCase());
  const by = new Map();
  for (const f of own) {
    const cat = (f.category || "").trim();
    const key = cat.toLowerCase();
    if (!by.has(key)) by.set(key, { category: cat, files: [] });
    by.get(key).files.push(f);
  }
  const rank = k => { const i = order.indexOf(k); return i < 0 ? (k ? order.length : order.length + 1) : i; };
  return [...by.entries()].sort((a, b) => rank(a[0]) - rank(b[0])).map(([, p]) => ({
    ...p, role: roleInPart(event, p.category, d), fromTop: roleFromTop(event, p.category, d),
  }));
}

/** More than one role → the message lists the parts. One role → as before. */
export const mixedRoles = parts => new Set((parts || []).map(p => p.role)).size > 1;

/** What {footage} says: the role's own phrase, or "your clips from judging and dancing". */
export function footagePhrase(parts, phrases = {}) {
  const roles = [...new Set((parts || []).map(p => p.role))];
  const one = r => phrases[r] || phrases.dancer || "all your rounds";
  if (roles.length <= 1) return one(roles[0] || "dancer");
  const words = roles.map(r => (ROLE_DOING[r] || r).toLowerCase());
  return "your clips from " + (words.length === 2 ? words.join(" and ")
    : words.slice(0, -1).join(", ") + " and " + words[words.length - 1]);
}

const label = p => (ROLE_DOING[p.role] || p.role) + (p.category ? ` · ${p.category}` : "");

/**
 * What goes where {links} is, for someone with more than one role:
 * one folder link → the parts listed above it; links per clip → each part
 * with its own links. One role → just the links, as before.
 */
export function partsLinks(parts, folderLink, linkOf = f => f.share_link) {
  if (!mixedRoles(parts)) {
    return folderLink || parts.flatMap(p => p.files.map(linkOf).filter(Boolean)).join("\n");
  }
  if (folderLink) {
    return parts.map(p => `${label(p)}: ${p.files.length} clip${p.files.length === 1 ? "" : "s"}`).join("\n")
      + "\n\n" + folderLink;
  }
  return parts.map(p => {
    const ls = p.files.map(linkOf).filter(Boolean);
    return ls.length ? `${label(p)}:\n${ls.join("\n")}` : "";
  }).filter(Boolean).join("\n\n");
}
