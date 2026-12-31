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
