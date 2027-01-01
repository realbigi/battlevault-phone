// 📊 Analytics (DAN-353): how numbers read, the same on the laptop and the phone
// (copied to phone-app/lib/ by tools/phone_lib.mjs — one implementation).

// What counts as output this week, in the order it's shown.
export const OUTPUT = [["named", "Clips named"], ["sent", "Clips sent"], ["posts", "Posts"]];

// How the automatic time works, in one sentence (laptop ⏱ / 📊 and the phone).
export const AUTO_TIME_NOTE = "Counts by itself while BattleVault is open in front of you and you're using it (mouse, keys or touch) — after 1 minute without, it stops until you're back. No clocking in needed.";

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// 95 → "1 h 35", 20 → "20 min", 3000 → "2 d 2 h"
export function fmtMin(min) {
  const m = Math.round(min || 0);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  if (h < 48) return r ? `${h} h ${String(r).padStart(2, "0")}` : `${h} h`;
  const d = Math.floor(h / 24), rh = h % 24;
  return rh ? `${d} d ${rh} h` : `${d} d`;
}

// "2026-12-28" → "28 Dec"
export function weekLabel(k) {
  if (!k) return "";
  const [, m, d] = k.split("-");
  return `${+d} ${MON[+m - 1] || ""}`;
}

// "2026-12" → "Dec 2026"
export function monthLabel(k) {
  if (!k) return "";
  const [y, m] = k.split("-");
  return `${MON[+m - 1] || ""} ${y}`;
}

// this week against last week, in words
export function change(now, before) {
  if (!before && !now) return "nothing last week either";
  if (!before) return "last week: 0";
  const d = Math.round(((now - before) / before) * 100);
  return `last week: ${before}${d ? ` (${d > 0 ? "+" : ""}${d} %)` : ""}`;
}
