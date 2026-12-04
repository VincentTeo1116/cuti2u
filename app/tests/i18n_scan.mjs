// Finds every UI text key in public/ with plain regular expressions (no JS parser, no browser). Used by tests/unit_v6.test.mjs.
// Limits, on purpose:
//  - only single-line string literals directly inside t("..."), t('...'), N_("...") or N_('...') are found (no template literals, no keys built at run time);
//  - lines that start with // are ignored, trailing comments are not (so never write t("...") inside a trailing comment);
//  - public/i18n.js is skipped (its header comment shows examples);
//  - in HTML only elements with a bare data-t attribute whose content is plain text, and the attributes listed in data-t-attr, are read;
//    the <title> and <meta name="description"> of each page are keys too (setLang translates them).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Files the lead is still writing (setup wizard + quiz): their strings are translated separately, so they are not scanned yet.
export const WIZARD_FILES = []; // the wizard is scanned like every other file; quiz-bank and quizcore texts are checked in unit_v7
export const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public");

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]));
const rel = (f) => path.relative(PUBLIC, f).split(path.sep).join("/");

const DQ = /\b(?:t|N_)\(\s*"((?:[^"\\\n]|\\.)*)"/g;
const SQ = /\b(?:t|N_)\(\s*'((?:[^'\\\n]|\\.)*)'/g;
const unDq = (s) => JSON.parse('"' + s + '"');
const unSq = (s) => s.replace(/\\(.)/g, "$1");

export function jsKeys() {
  const out = [];
  for (const f of walk(PUBLIC).filter((x) => x.endsWith(".js") && !rel(x).startsWith("lang/") && !rel(x).startsWith("vendor/") && rel(x) !== "i18n.js" && !WIZARD_FILES.includes(rel(x)))) {
    const src = fs.readFileSync(f, "utf8").split("\n").map((l) => (/^\s*\/\//.test(l) ? "" : l)).join("\n");
    for (const m of src.matchAll(DQ)) out.push({ key: unDq(m[1]), file: rel(f) });
    for (const m of src.matchAll(SQ)) out.push({ key: unSq(m[1]), file: rel(f) });
  }
  return out;
}

const decode = (s) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const attr = (tag, name) => { const m = new RegExp("\\s" + name + '="([^"]*)"').exec(tag); return m ? decode(m[1]) : null; };

export function htmlKeys() {
  const out = [];
  for (const f of walk(PUBLIC).filter((x) => x.endsWith(".html"))) {
    const src = fs.readFileSync(f, "utf8");
    for (const m of src.matchAll(/<([a-z0-9]+)\b([^>]*?)\sdata-t(?=[\s>])[^>]*>([^<]*)<\/\1>/g)) { const k = decode(m[3]).trim(); if (k) out.push({ key: k, file: rel(f) }); }
    for (const m of src.matchAll(/<[a-z][^>]*\sdata-t-attr="([^"]*)"[^>]*>/g)) {
      for (const a of m[1].split(/\s+/).filter(Boolean)) { const v = attr(m[0], a); if (v) out.push({ key: v, file: rel(f) }); }
    }
    const title = /<title>([^<]*)<\/title>/.exec(src); if (title) out.push({ key: decode(title[1]).trim(), file: rel(f) });
    const desc = /<meta name="description" content="([^"]*)"/.exec(src); if (desc) out.push({ key: decode(desc[1]), file: rel(f) });
  }
  return out;
}

export const allKeys = () => [...jsKeys(), ...htmlKeys()];
export const placeholders = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");

// t("..." + x) would split a sentence across languages: never allowed.
export function concatenated() {
  const out = [];
  for (const f of walk(PUBLIC).filter((x) => x.endsWith(".js") && !rel(x).startsWith("lang/") && !rel(x).startsWith("vendor/") && rel(x) !== "i18n.js" && !WIZARD_FILES.includes(rel(x)))) {
    const src = fs.readFileSync(f, "utf8");
    src.split("\n").forEach((l, i) => { if (!/^\s*\/\//.test(l) && /\b(?:t|N_)\(\s*(?:"[^"]*"|'[^']*')\s*\+/.test(l)) out.push(`${rel(f)}:${i + 1}`); });
  }
  return out;
}

if (process.argv[2] === "--dump") console.log(JSON.stringify([...new Set(allKeys().map((k) => k.key))], null, 1));
