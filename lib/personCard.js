// 📇 A person's contact card, shared by the laptop and the phone (DAN-354).
// The phone sends only the fields it changed; the laptop applies them with
// its own update_dancer.
export const STYLES = ["Breaking", "Popping", "Locking", "Hip-hop", "House", "Waacking", "Krump", "Voguing", "All styles", "Other"];
export const ROLES = ["Dancer", "Host", "DJ", "Judge", "MC", "Photographer", "Organizer"];
export const CARD_FIELDS = ["crew", "wa", "roles", "styles", "type", "gender", "aliases", "contact_via_id", "dm_closed"];

// the phone's snapshot keys → the card
export const cardOf = p => ({
  crew: p.cr || "", wa: p.wa || "", roles: p.ro || ["Dancer"], styles: p.sy || [], type: p.t || "person",
  gender: p.g || "", aliases: p.al || [], contact_via_id: p.via || "", dm_closed: !!p.dmc,
});
// …and back, for edits not in the laptop's copy yet
export function cardOnto(p, set) {
  const k = { crew: "cr", wa: "wa", roles: "ro", styles: "sy", type: "t", gender: "g", aliases: "al", contact_via_id: "via", dm_closed: "dmc" };
  const out = { ...p };
  for (const [f, v] of Object.entries(set || {})) if (k[f]) out[k[f]] = f === "dm_closed" ? (v ? 1 : 0) : v;
  return out;
}
const norm = (f, v) => typeof v === "string" ? v.trim() : f === "dm_closed" ? !!v : v;
export function cardPatch(before, after) {
  const out = {};
  for (const f of CARD_FIELDS) {
    const a = norm(f, before[f]), b = norm(f, after[f]);
    if (JSON.stringify(a) !== JSON.stringify(b)) out[f] = b;
  }
  return out;
}
export const toggleTag = (list, v) => list.includes(v) ? list.filter(x => x !== v) : [...list, v];
