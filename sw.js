// App shell cache — the phone app opens with no signal. Videos and pCloud API
// calls always go to the network (they aren't cached here).
const SHELL = "bv-shell-v38";
const FILES = ["./", "index.html", "manifest.webmanifest", "icon.svg", "icon-192.png", "icon-512.png",
  // the laptop's own Send / clip rules, copied by tools/phone_lib.mjs (DAN-334)
  "lib/dmMessage.js", "lib/personParts.js", "lib/categoryKinds.js", "lib/captionCredits.js",
  "lib/fileState.js", "lib/sendState.js", "lib/nameHandle.js",   // + name / @handle (DAN-337)
  "lib/dmReply.js",                                               // 💬 DM replies (DAN-346)
  "lib/eventSettings.js",                                         // ⚙ event settings (DAN-348)
  "lib/personCard.js",                                            // 📇 contact card (DAN-354)
  "lib/playbook.js", "lib/playbook.md",                            // 📘 Playbook, offline
  "lib/analyticsFormat.js",                                       // 📊 analytics (DAN-353)
  "lib/postState.js",                                             // 💬 Feedback (DAN-361)
  "lib/theme.css",   // the one style sheet, same as the laptop (DAN-345)
  "mpegts.js"];   // plays pCloud's 720p stream (DAN-330)
self.addEventListener("install", e => e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("bv-shell") && k !== SHELL).map(k => caches.delete(k))))
    .then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== "GET") return;
  if (u.pathname.endsWith("/__bvstream")) return;   // the app hands the pCloud stream over itself (DAN-330)
  // network first so updates land, cache when offline
  e.respondWith(fetch(e.request).then(r => {
    const copy = r.clone(); caches.open(SHELL).then(c => c.put(e.request, copy)); return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
