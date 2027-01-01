// 📘 Playbook: the ONE renderer of docs/BATTLE_DAY.md, for the laptop tab and
// the phone (copied to phone-app/lib/ by tools/phone_lib.mjs, with the text
// itself as lib/playbook.md). Pure: markdown in, HTML out. Handles what the
// playbook uses: headings, paragraphs, lists, tables, **bold**, *italic*,
// `code`, [links](url), --- and <a id="x"></a> anchors.

const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// "🐔 Don't chicken out" → "dont-chicken-out"
export function slug(text) {
  return String(text).toLowerCase().replace(/<[^>]+>/g, "").replace(/['’]/g, "")
    .replace(/[^a-z0-9\s-]/g, " ").trim().replace(/\s+/g, "-").replace(/-+/g, "-");
}

function inline(s) {
  const codes = [];
  let t = esc(s).replace(/`([^`]+)`/g, (_, c) => { codes.push(c); return `\u0000${codes.length - 1}\u0000`; });
  t = t.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, txt, url) => {
    const u = url.replace(/&amp;/g, "&");
    if (u.startsWith("#")) return `<a href="${esc(u)}" data-anchor="${esc(u.slice(1))}">${txt}</a>`;
    if (!/^https?:\/\//i.test(u)) return txt;        // only web links and in-page anchors
    return `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${txt}</a>`;
  });
  t = t.replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<i>$2</i>");
  return t.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[+i]}</code>`);
}

const cells = line => line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(c => c.trim());

// → { html, sections: [{ id, title, level }] }
export function renderPlaybook(md) {
  const lines = String(md || "").replace(/\r\n?/g, "\n").split("\n");
  const out = [], sections = [];
  let pendingId = null, para = [], list = null;
  const flushPara = () => { if (para.length) { out.push(`<p>${inline(para.join(" "))}</p>`); para = []; } };
  const flushList = () => { if (list) { out.push(`<${list.tag}>${list.items.map(parts => `<li>${parts.map(inline).join("<br>")}</li>`).join("")}</${list.tag}>`); list = null; } };
  const flush = () => { flushPara(); flushList(); };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const anchor = line.match(/^<a id="([a-z0-9-]+)"><\/a>\s*$/i);
    if (anchor) { flush(); pendingId = anchor[1]; continue; }
    if (!line.trim()) { flush(); continue; }
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      flush();
      const level = h[1].length, title = h[2].trim(), id = pendingId || slug(title);
      pendingId = null;
      sections.push({ id, title, level });
      out.push(`<h${level} id="${esc(id)}">${inline(title)}</h${level}>`);
      continue;
    }
    if (/^-{3,}\s*$/.test(line)) { flush(); out.push("<hr>"); continue; }
    if (/^\s*\|/.test(line) && /^\s*\|?\s*:?-{3,}/.test(lines[i + 1] || "")) {
      flush();
      const head = cells(line);
      i += 1;
      const rows = [];
      while (i + 1 < lines.length && /^\s*\|/.test(lines[i + 1])) rows.push(cells(lines[++i]));
      out.push(`<div class="pb-table"><table><thead><tr>${head.map(c => `<th>${inline(c)}</th>`).join("")}</tr></thead>`
        + `<tbody>${rows.map(r => `<tr>${r.map(c => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
      continue;
    }
    const li = line.match(/^\s*(?:([-*])|(\d+)\.)\s+(.*)$/);
    if (li) {
      flushPara();
      const tag = li[1] ? "ul" : "ol", indent = /^\s{2,}/.test(line);
      if (indent && list) { list.items[list.items.length - 1].push(li[3]); continue; }
      if (!list || list.tag !== tag) { flushList(); list = { tag, items: [] }; }
      list.items.push([li[3]]);
      continue;
    }
    if (list && /^\s{2,}\S/.test(line)) { const last = list.items[list.items.length - 1]; last[last.length - 1] += " " + line.trim(); continue; }
    flushList();
    para.push(line.trim());
  }
  flush();
  return { html: out.join("\n"), sections };
}
