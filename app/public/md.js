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

const ITEM = /^(\s*)(?:([-*•])|(\d{1,3})[.)])\s+(.*)$/;
const indentOf = (s) => /^\s*/.exec(s)[0].length;

// Lists nest by indentation ("1. Place" then "   - detail"), numbered lists keep their numbers across a nested list or a
// blank line, and an indented plain line inside a list continues the item above it.
export function renderMd(text) {
  const lines = String(text || "").replace(/\r/g, "").replace(/\t/g, "    ").split("\n");
  const out = [];
  const stack = []; // open lists, outermost first: { type: "ul" | "ol", indent }
  let para = [];
  const flushPara = () => { if (para.length) { out.push("<p>" + para.join("<br>") + "</p>"); para = []; } };
  const closeDeeper = (indent) => { while (stack.length && stack[stack.length - 1].indent > indent) out.push(`</li></${stack.pop().type}>`); };
  const closeAll = () => closeDeeper(-1);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trimEnd();
    let m;
    if (!line.trim()) {
      flushPara();
      if (stack.length) { // models often put blank lines between items: keep the list open when it goes on
        let j = i + 1; while (j < lines.length && !lines[j].trim()) j++;
        const next = lines[j];
        if (next === undefined || !(ITEM.test(next) || indentOf(next) >= 2)) closeAll();
      }
      continue;
    }
    if ((m = /^\s{0,3}#{1,4}\s+(.*)$/.exec(line))) { flushPara(); closeAll(); out.push("<h4>" + inline(m[1]) + "</h4>"); continue; }
    if ((m = ITEM.exec(line))) {
      flushPara();
      const indent = m[1].length, type = m[2] ? "ul" : "ol", n = m[3] ? Number(m[3]) : 1;
      closeDeeper(indent);
      const top = stack[stack.length - 1];
      if (top && top.indent === indent && top.type === type) { out.push("</li><li>" + inline(m[4])); continue; }
      if (top && top.indent === indent) { stack.pop(); out.push(`</li></${top.type}>`); }
      // a new list: nested inside the item still open above it, or at the top level
      out.push(`<${type}${type === "ol" && n !== 1 ? ` start="${n}"` : ""}><li>` + inline(m[4]));
      stack.push({ type, indent });
      continue;
    }
    if (/^\s*(---|\*\*\*)\s*$/.test(line)) { flushPara(); closeAll(); out.push("<hr>"); continue; }
    if (stack.length && indentOf(line) >= 2) { out.push("<br>" + inline(line.trim())); continue; } // continues the item above
    closeAll();
    para.push(inline(line));
  }
  flushPara(); closeAll();
  return out.join("");
}

// plain text for Copy / Share: markers removed, structure (numbers, indentation) kept
export function toPlain(text) {
  return String(text || "")
    .replace(/\r/g, "")
    .replace(/^\s{0,3}#{1,4}\s+/gm, "")
    .replace(/\*\*([^*]+?)\*\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^(\s*)[*•]\s+/gm, "$1- ")
    .replace(/^\s*(---|\*\*\*)\s*$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
