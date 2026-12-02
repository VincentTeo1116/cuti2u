// Safe markdown-lite renderer (R3). Everything is HTML-escaped FIRST, then a few patterns are turned into tags,
// so model output (or a shared snapshot) can never inject markup or script.
export function esc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function inline(s) {
  let t = esc(s);
  t = t.replace(/`([^`]+)`/g, "<code>$1</code>");
  t = t.replace(/\*\*([^*]+?)\*\*/g, "<strong>$1</strong>");
  t = t.replace(/(^|[\s(])\*([^*\s][^*]*?)\*(?=[\s).,!?:;]|$)/g, "$1<em>$2</em>");
  return t;
}

export function renderMd(text) {
  const lines = String(text || "").replace(/\r/g, "").split("\n");
  const out = [];
  let list = null; // "ul" | "ol"
  let para = [];
  const flushPara = () => { if (para.length) { out.push("<p>" + para.join("<br>") + "</p>"); para = []; } };
  const closeList = () => { if (list) { out.push(`</${list}>`); list = null; } };
  for (const raw of lines) {
    const line = raw.trimEnd();
    let m;
    if (!line.trim()) { flushPara(); closeList(); continue; }
    if ((m = /^\s{0,3}#{1,4}\s+(.*)$/.exec(line))) { flushPara(); closeList(); out.push("<h4>" + inline(m[1]) + "</h4>"); continue; }
    if ((m = /^\s*[-*•]\s+(.*)$/.exec(line))) {
      flushPara();
      if (list !== "ul") { closeList(); out.push("<ul>"); list = "ul"; }
      out.push("<li>" + inline(m[1]) + "</li>");
      continue;
    }
    if ((m = /^\s*\d{1,2}[.)]\s+(.*)$/.exec(line))) {
      flushPara();
      if (list !== "ol") { closeList(); out.push("<ol>"); list = "ol"; }
      out.push("<li>" + inline(m[1]) + "</li>");
      continue;
    }
    if (/^\s*(---|\*\*\*)\s*$/.test(line)) { flushPara(); closeList(); out.push("<hr>"); continue; }
    closeList();
    para.push(inline(line));
  }
  flushPara(); closeList();
  return out.join("");
}

// plain text for Copy / Share: markers removed, structure kept
export function toPlain(text) {
  return String(text || "")
    .replace(/\r/g, "")
    .replace(/^\s{0,3}#{1,4}\s+/gm, "")
    .replace(/\*\*([^*]+?)\*\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^\s*[*•]\s+/gm, "- ")
    .replace(/^\s*(---|\*\*\*)\s*$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
