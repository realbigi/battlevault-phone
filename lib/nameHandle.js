import { cleanHandle } from "./captionCredits.js";

/*
 * Name + Instagram in one box (29 Dec 2026): naming people from screenshots of
 * other people's posts, the handle is what you have. "@funky.mouse",
 * "Funky Mouse @funky.mouse" and "Funky Mouse" (+ a separate IG field) all work.
 *
 *   splitNameHandle("Funky Mouse @funky.mouse") → { name: "Funky Mouse", ig: "funky.mouse" }
 *   splitNameHandle("@funky.mouse")             → { name: "funky.mouse", ig: "funky.mouse" }
 *   splitNameHandle("Funky Mouse", "@fm")       → { name: "Funky Mouse", ig: "fm" }
 *
 * A handle typed into the name box wins over the IG field. With only a handle
 * the name is the handle — the same rule as POST /dancers/ensure.
 */
export function splitNameHandle(text, igField = "") {
  let t = String(text || "").trim();
  let ig = "";
  const m = t.match(/(^|\s)@([A-Za-z0-9._]+)\s*$/) || t.match(/(^|\s)(?:https?:\/\/)?(?:www\.)?instagram\.com\/([A-Za-z0-9._]+)\/?\S*\s*$/i);
  if (m) {
    ig = cleanHandle(m[2]);
    t = t.slice(0, m.index).trim();
  }
  if (!ig) ig = cleanHandle(igField);
  const name = t || ig;
  return { name, ig };
}

/** An Instagram handle as compared: no @, no case. */
export const igKey = h => cleanHandle(h).toLowerCase();

/*
 * DAN-324: the text Instagram's "Share" hands to BattleVault → the profile's
 * exact handle, or "" when it isn't a profile (a post, reel or other link).
 *   "https://www.instagram.com/funky.mouse?igsh=abc"            → "funky.mouse"
 *   "Check out Funky's profile https://instagram.com/funky.mouse/" → "funky.mouse"
 *   "https://www.instagram.com/stories/funky.mouse/3301/"        → "funky.mouse"
 *   "https://www.instagram.com/p/C1x2y3/"                        → ""
 *   "@funky.mouse"                                               → "funky.mouse"
 */
const IG_NOT_PROFILE = new Set(["p", "reel", "reels", "tv", "explore", "accounts", "direct", "about", "legal", "s", "share", "web", "developer"]);
export function sharedHandle(text) {
  const t = String(text || "");
  const m = t.match(/(?:https?:\/\/)?(?:www\.|m\.)?instagram\.com\/([A-Za-z0-9._]+)(?:\/([A-Za-z0-9._]+))?/i);
  if (m) {
    let h = m[1];
    if (h.toLowerCase() === "stories" || h.toLowerCase() === "_u") h = m[2] || "";
    else if (IG_NOT_PROFILE.has(h.toLowerCase())) return "";
    return cleanHandle(h);
  }
  const a = t.trim().match(/^@?([A-Za-z0-9._]{1,30})$/);
  return a && /[A-Za-z0-9_]/.test(a[1]) ? cleanHandle(a[1]) : "";
}
