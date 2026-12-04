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

const STOP_HEAD = /^(stops?|meals?|food|dining|restaurants?|itinerary|route|schedule|day\s*\d+|第\s*\d+\s*天|站点|行程|路线|餐食|美食|餐饮|餐厅|perhentian|makanan|hidangan|jadual|hari\s*\d+)\b/i;
const TIME_RE = /^(\d{1,2}:\d{2}(?:\s*[ap]m)?)\s*(?:[-–—·:]\s*)?/i;
const DIET_TAG_RE = /\b(non[-\s]?halal|not\s+halal|jakim(?:\s+certified)?\s+halal|muslim[-\s]?owned|halal|vegetarian(?:\s+options?)?|vegan)\b|(非清真|清真|有素食(?:选项)?|素食|tidak\s+halal|bukan\s+halal)/gi;

function extractDietTags(text) {
  const tags = [];
  const seen = new Set();
  const cleaned = String(text || "").replace(DIET_TAG_RE, (match) => {
    const low = match.toLowerCase().trim();
    const isBad = /^(non|not|非|tidak|bukan)/.test(low);
    const kind = isBad ? "bad" : "ok";
    const key = kind + ":" + low.replace(/\s+/g, " ");
    if (!seen.has(key)) {
      seen.add(key);
      tags.push({ label: match.trim(), kind });
    }
    return "";
  });
  const rest = cleaned
    .split(/\s*[·|,;]\s*/)
    .map((s) => s.replace(/^[-–—:()（）\s]+|[-–—:()（）\s]+$/g, "").trim())
    .filter(Boolean)
    .join(" · ");
  return { rest, tags };
}

// Turns numbered/bulleted "Stops" and "Meals" lists in AI replies into the timeline card flow.
export function enhanceStopsFlow(root) {
  if (!root || typeof root.querySelectorAll !== "function") return;
  for (const list of [...root.querySelectorAll("ol, ul")]) {
    if (list.closest("li")) continue; // skip nested detail lists
    const items = [...list.children].filter((n) => n.tagName === "LI");
    if (items.length < 2) continue;
    const prev = list.previousElementSibling;
    const prevText = prev ? prev.textContent.trim() : "";
    const hasStopHeading = STOP_HEAD.test(prevText);
    const looksLikeStops = items.every((li) => {
      const hasStrong = !!li.querySelector(":scope > strong");
      const hasSub = !!li.querySelector(":scope > ul, :scope > ol");
      const hasParen = /\([^)]+\)/.test(li.textContent);
      return hasStrong && (hasSub || hasParen);
    });
    if (!hasStopHeading && !looksLikeStops) continue;

    const flow = document.createElement("div");
    flow.className = "stop-flow";
    flow.setAttribute("data-testid", "stop-flow");
    const start = list.tagName === "OL" ? Number(list.getAttribute("start") || 1) : 1;

    items.forEach((li, idx) => {
      const subParts = [...li.querySelectorAll(":scope > ul > li, :scope > ol > li")].map((x) => x.textContent.trim()).filter(Boolean);
      const clone = li.cloneNode(true);
      clone.querySelectorAll(":scope > ul, :scope > ol").forEach((n) => n.remove());

      let raw = clone.textContent.replace(/\s+/g, " ").trim();
      let timeLabel = String(start + idx).padStart(2, "0");
      const tm = TIME_RE.exec(raw);
      if (tm) { timeLabel = tm[1]; raw = raw.slice(tm[0].length).trim(); }

      const strong = clone.querySelector(":scope > strong");
      let title = strong ? strong.textContent.trim() : "";
      let rest = raw;
      if (title && rest.startsWith(title)) {
        rest = rest.slice(title.length).trim();
      } else if (!title) {
        const split = rest.split(/\s*[—–\-·]\s*|\s*\(/);
        title = split[0].trim();
        rest = rest.slice(title.length).trim();
      }
      rest = rest.replace(/^[-–—·:]\s*/, "").replace(/^\(([^)]+)\)$/, "$1").trim();
      const rawDetails = [rest, ...subParts].filter(Boolean).join(" · ");
      const { rest: details, tags } = extractDietTags(rawDetails);

      const row = document.createElement("div");
      row.className = "stop-row";
      const timeEl = document.createElement("span");
      timeEl.className = "stop-time";
      timeEl.textContent = timeLabel;
      const track = document.createElement("span");
      track.className = "stop-track";
      track.setAttribute("aria-hidden", "true");
      const dot = document.createElement("span");
      dot.className = "stop-dot";
      track.append(dot);
      const card = document.createElement("div");
      card.className = "stop-card";
      const titleEl = document.createElement("strong");
      titleEl.className = "stop-title";
      titleEl.textContent = title || raw;
      card.append(titleEl);
      if (tags.length) {
        const tagWrap = document.createElement("div");
        tagWrap.className = "stop-tags";
        for (const tg of tags) {
          const span = document.createElement("span");
          span.className = `stop-tag ${tg.kind}`;
          span.textContent = tg.label;
          tagWrap.append(span);
        }
        card.append(tagWrap);
      }
      if (details) {
        const subEl = document.createElement("span");
        subEl.className = "stop-sub";
        subEl.textContent = details;
        card.append(subEl);
      }
      row.append(timeEl, track, card);
      flow.append(row);
    });

    list.replaceWith(flow);
  }
}
