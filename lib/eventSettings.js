// ⚙ Event settings — the parts the laptop's settings form and the phone's
// settings screen share (DAN-348). Pure: no React, no DOM. The phone gets a
// copy in phone-app/lib/ (node tools/phone_lib.mjs) — one implementation.

// the standard rounds of a bracket (custom ones are added per event)
export const ROUNDS = ["Preselection", "Top 32", "Top 16", "Top 8", "Top 4", "Final", "Judge Demos", "Vibes", "Battle winner"];

// non-battle parts of an event: their own category, no rounds → clips go
// straight into <Category>/ (one click each, DAN-301)
export const QUICK_CATEGORIES = ["DJ", "Judges", "MC", "Showcase", "Vibes"];

// what kind of event — decides how early its clips render (paid first)
export const EVENT_KINDS = [["paid", "💰 Paid"], ["featured", "⭐ I'm featured"], ["personal", "🙂 Just for me"]];

// stage 1: a LUT per camera source (each clip's source is auto-detected)
export const GRADE_CAMERAS = [
  { key: "dji", label: "🎥 DJI (D-Log)", note: "DJI_… clips → D-Log to Rec.709" },
  { key: "pixel", label: "📱 Pixel phone (HDR)", note: "PXL_… HLG footage → HLG to Rec.709" },
  { key: "blackmagic", label: "🎬 Blackmagic app", note: "A001_… already Rec.709 in-camera — usually none" },
];
// stage 2: one signature look applied after normalizing, so all cameras match
export const LOOK_CAMERAS = [
  { key: "blackmagic", label: "🎬 Blackmagic app", note: "your reference look — usually leave as none" },
  { key: "pixel", label: "📱 Pixel phone", note: "a look to match it to the Blackmagic footage" },
  { key: "dji", label: "🎥 DJI", note: "a look to match it to the Blackmagic footage" },
];

// where the watermark sits ("" = the general setting)
export const WM_POSITIONS = ["top-center", "bottom-center", "top-left", "top-right", "bottom-left", "bottom-right", "center"];

// [{match, lut}] lists: the LUT for one camera, and a copy with it changed.
// Grades keep an empty entry ("no grade" on purpose); looks drop it.
export const camLut = (list, key) => (list || []).find(r => (r.match || "").toLowerCase() === key)?.lut || "";
export function setCamLut(list, key, lut, dropEmpty = false) {
  const rest = (list || []).filter(r => (r.match || "").toLowerCase() !== key);
  return dropEmpty && !lut ? rest : [...rest, { match: key, lut }];
}

// a round on / off in a list of rounds
export const toggleRound = (rounds, r) => (rounds || []).includes(r) ? rounds.filter(x => x !== r) : [...(rounds || []), r];

// the fields the settings form changes, in the laptop's PATCH /events shape
export const SETTINGS_FIELDS = ["type", "name", "short_name", "date", "time_blocks", "folder_path", "location",
  "location_lat", "location_lon", "event_kind", "watermark_enabled", "camera_luts", "default_lut", "camera_looks",
  "crop_vertical", "bracket_structure", "categories", "notes"];

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

// only what changed between the form as opened and as saved — so a save
// never writes back a field someone else changed meanwhile
export function settingsPatch(before, after) {
  const out = {};
  for (const k of SETTINGS_FIELDS) if (k in after && !same(before?.[k], after[k])) out[k] = after[k];
  if ("event_kind" in out) out.paid = out.event_kind === "paid";       // paid keeps the softer support ask in sync
  if ("location" in out && !("location_lat" in out)) { out.location_lat = after.location_lat ?? null; out.location_lon = after.location_lon ?? null; }
  return out;
}

// a category switched to 🚫 no watermark that wasn't before (DAN-301: its
// watermarked copies can go to the pCloud trash)
export const newlyNoWatermark = (before, after) => (after || [])
  .filter(c => c.watermark === false && !(before || []).some(b => (b.name || "").trim().toLowerCase()
    === (c.name || "").trim().toLowerCase() && b.watermark === false))
  .map(c => c.name);

// a new event's form (the laptop's "＋ New event" and the phone's, DAN-352)
export const emptyEvent = (today = new Date().toISOString().slice(0, 10)) => ({
  name: "", short_name: "", date: today,
  folder_path: "", location: "", style: "", type: "event", notes: "", paid: false, event_kind: "",
  watermark_enabled: true,
  color_grade: false, lut: "",
  camera_luts: [], default_lut: "",   // per-camera LUTs: [{match,lut}] + fallback
  camera_looks: [],                   // stage-2 "look" LUT per source: [{match,lut}]
  crop_vertical: false,               // centre-crop landscape clips to 9:16
  bracket_structure: [],
  categories: [],
  time_blocks: [],                    // 📥 arrived/left per day — clips filmed then come in by themselves
});

// a new event's standard LUT per camera source (each clip's source is auto-detected
// at watermark time): DJI → D-Log LUT · Pixel phone (HLG) → HLG→709 · Blackmagic app
// (Rec.709) → none. From the LUT folder's names, else the standard ones in Settings.
export function defaultCameraLuts(names, settingsCamLuts, settingsDefaultLut) {
  const std = { dji: ((settingsCamLuts || []).find(x => /dji/i.test(x.match || "")) || {}).lut || "", pixel: settingsDefaultLut || "" };
  const pick = (key, ...subs) => (names || []).find(n => subs.some(x => n.toLowerCase().includes(x))) || std[key] || "";
  return [
    { match: "dji", lut: pick("dji", "d-log", "dlog", "dji") },
    { match: "pixel", lut: pick("pixel", "hlg") },
    { match: "blackmagic", lut: "" },   // already graded in-camera → no LUT
  ];
}
