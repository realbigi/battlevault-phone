/*
 * 📋 Caption credits (DAN-301) — Michael's Instagram captions end with a
 * credit block:
 *   🕺🏾: @dancer
 *   🗒️: @organiser_account - 1vs1 Hiphop - Final
 *   🎧: @dj
 *   👨🏾‍⚖️: @judge1 & @judge2 & @judge3
 *   🎤: @host
 *   🧠: @brains
 *   🎥: @dancebigi          ← Michael himself, skipped
 *   📍: @venue              ← the venue's account (an event page), not a role
 * parseCaptionCredits turns that into roles. Pure — no React, no API — so the
 * node tests (tests/js) can run it.
 */

// Skin tones, variation selector, zero-width joiner, gender signs: the same
// emoji comes in many spellings (👨🏾‍⚖️, 👩‍⚖️, ⚖️, 🗒, 🗒️ …).
const NOISE = /[\u{1F3FB}-\u{1F3FF}\uFE0E\uFE0F\u200D\u2640\u2642]/gu;
const strip = s => s.replace(NOISE, "");

// Checked in order; first match wins. Keys match EVENT_ROLES in NotesMode.jsx.
const EMOJI_KEYS = [
  ["skip", /🎥|📹|📸|📷/u],
  ["venue", /📍/u],
  ["dancer", /🕺|💃/u],
  ["judge", /⚖/u],
  ["teacher", /🏫/u],
  ["organiser", /🗒|📋/u],
  ["dj", /🎧/u],
  ["host", /🎤|🎙/u],
  ["brains", /🧠|💡/u],
];

export const CREDIT_ROLE_KEYS = ["organiser", "dj", "judge", "host", "brains", "teacher"];

/** "@Foo.bar." → "Foo.bar" (IG handles never end with a dot). */
export function cleanHandle(h) {
  return String(h || "").trim().replace(/^@+/, "")
    .replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").split(/[/?]/)[0]
    .replace(/\.+$/, "");
}

/**
 * → { roles: {organiser: ["@x"], dj: [...], ...}, venue: ["@v"], dancers: ["@d"], skipped: ["@dancebigi"] }
 * Only roles that appear are in `roles`. Handles keep their spelling, one "@".
 */
export function parseCaptionCredits(text) {
  const out = { roles: {}, venue: [], dancers: [], skipped: [] };
  for (const raw of String(text || "").split(/\r?\n/)) {
    const m = raw.match(/^\s*([^:：@\w\s][^:：]{0,24}?)\s*[:：]\s*(.*)$/u);
    if (!m) continue;
    const head = strip(m[1]);
    const hit = EMOJI_KEYS.find(([, rx]) => rx.test(head));
    if (!hit) continue;
    const handles = [...m[2].matchAll(/@([A-Za-z0-9._]+)/g)].map(x => cleanHandle(x[1])).filter(Boolean).map(h => "@" + h);
    if (!handles.length) continue;
    const key = hit[0];
    const into = key === "skip" ? out.skipped : key === "venue" ? out.venue : key === "dancer" ? out.dancers
      : (out.roles[key] = out.roles[key] || []);
    for (const h of handles) {
      if (!into.some(y => y.toLowerCase() === h.toLowerCase())) into.push(h);
    }
  }
  return out;
}
