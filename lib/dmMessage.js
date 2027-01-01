import { personParts, footagePhrase, partsLinks } from "./personParts.js";

/*
 * 📤 The DM a person gets in Send: ONE place that writes it, used by the
 * laptop's Send step (SendMode.jsx) and by the phone's Send (phone-app/lib/ is
 * a copy of this file, checked by tests/js/phoneLib.test.mjs) — DAN-334.
 * Pure: no React, no API.
 *
 * The message is assembled from named BLOCKS defined once in Settings
 * (message_blocks); per event you flip single blocks on/off (event.msg_blocks)
 * so everyone gets the same DM but you can drop, say, the late-reply apology
 * for one event. Two pseudo-blocks aren't in the library: "custom" is free text
 * written per event (inserted after the main block), and "support" keeps its
 * own paid/unpaid wording + payment methods.
 */

const parse = (v, fb) => {
  if (v && typeof v === "object") return v;
  try { const x = JSON.parse(v || ""); return x ?? fb; } catch { return fb; }
};

/** The block library from Settings. */
export function blockLibOf(settings) {
  const arr = parse(settings?.message_blocks, []);
  return Array.isArray(arr) ? arr : [];
}

/** {footage} phrases per role (Settings → role_footage_phrases). */
export function rolePhrasesOf(settings) {
  const o = parse(settings?.role_footage_phrases, {});
  return o && typeof o === "object" ? o : {};
}

/** Is a block on for this event? The event's override wins, else the block's default. */
export function blockIsOn(overrides, key, def) {
  const ov = overrides?.[key];
  return ov === undefined || ov === null ? !!def : !!ov;
}

/** "If you value it, feel free to support it" — only the methods filled in. */
export function supportBlock(settings, event) {
  let methods = parse(settings?.support_methods, []);
  if (!Array.isArray(methods)) methods = [];
  const filled = methods.filter(m => m?.value?.trim() && m?.label?.trim());
  if (!filled.length) return "";   // switched on but nothing configured yet
  // Paid events use the softer "no need, but the door's open" template.
  const tpl = (event?.paid
    ? (settings?.dm_support_paid_template ||
       "\n\nI'm already covered for this event, so no need — but if you value the work and want to support it anyway, the door's always open:\n{support}")
    : (settings?.dm_support_template ||
       "\n\nFilming and sending all this out is real work and I do it with passion — I'll keep doing it either way. But if you value it and want to support it, feel free to:\n{support}"));
  return tpl.replaceAll("{support}",
    filled.map(m => `${m.label.trim()}: ${m.value.trim()}`).join("\n"));
}

/**
 * The whole DM for one person.
 *   event, settings      — as the laptop has them (event.msg_blocks overrides by default)
 *   dancer, files        — the person and their clips in this event
 *   link                 — their one group link (or null → the clips' own links)
 *   relays               — [{ dancer, links: [..] }] people this one passes clips on for
 *   overrides/customText — optional: the Send screen's unsaved state
 *   sampleLinks          — the live preview's stand-in for real links
 */
export function buildDm({ event, settings, dancer, files, link = null, relays = [],
                          overrides, customText, sampleLinks }) {
  const ov = overrides !== undefined ? overrides : (event?.msg_blocks || {});
  const custom = customText !== undefined ? customText : (event?.msg_custom || "");
  const on = (key, def) => blockIsOn(ov, key, def);
  const blockLib = blockLibOf(settings);
  const evName = event?.name || "";
  const parts = personParts(event, null, dancer, files || []);
  const links = sampleLinks !== undefined ? sampleLinks : partsLinks(parts, link);
  const name = dancer?.name || "";
  const footage = footagePhrase(parts, rolePhrasesOf(settings));
  const customOn = on("custom", false) && (custom || "").trim();
  let msg = "";
  if (blockLib.length) {
    const out = [];
    let linksIn = false, customInserted = false;
    // 📝 #29 "assume yes unless no" (DAN-346): that line replaces the "all good if I tag you?" question
    const assumeOk = blockLib.some(b => b.key === "assume_ok" && on(b.key, b.on));
    for (const b of blockLib) {
      if (b.key === "self_post" && assumeOk) continue;
      if (on(b.key, b.on)) {
        let t = (b.text || "").replaceAll("{name}", name).replaceAll("{event}", evName)
          .replaceAll("{footage}", footage);
        if (t.includes("{links}")) { t = t.replaceAll("{links}", links); linksIn = true; }
        if (t.trim()) out.push(t.trim());
      }
      if (b.key === "main" && customOn) {
        out.push(custom.trim().replaceAll("{name}", name).replaceAll("{event}", evName));
        customInserted = true;
      }
    }
    if (customOn && !customInserted)
      out.push(custom.trim().replaceAll("{name}", name).replaceAll("{event}", evName));
    msg = out.join("\n\n");
    // Safety net: never drop the links, even if no enabled block carries them.
    if (!linksIn && links) msg += (msg ? "\n\n" : "") + links;
  } else {
    // Legacy fallback for a DB with no block library defined yet.
    const tpl = settings?.dm_template ||
      "Hei {name}! 👋\n\nHere are all your rounds from the battle!\n\n{links}\n\nFeel free to post / collab, just don't forget to tag me 🙏";
    msg = tpl.replaceAll("{name}", name).replaceAll("{links}", links)
      .replaceAll("{event}", evName).replaceAll("{footage}", footage);
  }
  // One hand-off block per person this dancer passes clips on for
  const relayTpl = settings?.dm_relay_template ||
    "\n\nAlso — I filmed {for_name} but don't have their contact. Could you pass these on?\n\n{links}";
  if (relays.length > 2 && !settings?.dm_relay_template) {
    // many (e.g. everyone without a contact → the event page): one ask, then a list per person
    msg += `\n\nAlso — I filmed these dancers but don't have their contact. Could you pass their clips on (or share/tag them)?\n\n`
      + relays.map(rg => `${rg.dancer.name}:\n${(rg.links || []).join("\n")}`).join("\n\n");
  } else for (const rg of relays) {
    msg += relayTpl
      .replaceAll("{for_name}", rg.dancer.name)
      .replaceAll("{links}", (rg.links || []).join("\n"))
      .replaceAll("{event}", evName);
  }
  // Support ask last, but only if the "support" block is on for this event.
  return msg + (on("support", settings?.dm_support_enabled === "1") ? supportBlock(settings, event) : "");
}
