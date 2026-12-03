// Collects free-licence photos for attractions from Wikimedia Commons (through each attraction's wiki_url), resizes them to small
// WebP files that the app serves itself, and makes contact sheets for a human check. Run from app/:
//   node scripts/photos.mjs fetch <workdir>     -> <workdir>/candidates.json + downloaded thumbnails
//   node scripts/photos.mjs convert <workdir>   -> public/images/places/*.webp + <workdir>/sheets/*.png
//   node scripts/photos.mjs publish <workdir>   -> public/photos.json from <workdir>/approved.json (ids/files a person approved)
//   node scripts/photos.mjs add <workdir>       -> same for a batch of new places (fetched with PHOTO_IDS=...): merges, keeps existing photos
//   node scripts/photos.mjs drop <names>         -> removes published photos (names as in docs/PHOTOS_REVIEW.md)
//   node scripts/photos.mjs review               -> rewrites docs/PHOTOS_REVIEW.md
// Only CC0, public-domain, CC BY and CC BY-SA files are used; non-free (fair-use) files, maps, logos and flags are skipped.
// The app never contacts Wikimedia: users' browsers only load our own copies.
import fs from "node:fs";
import path from "node:path";

const [mode, work] = process.argv.slice(2);
if (!mode || (mode !== "review" && !work)) { console.error("usage: node scripts/photos.mjs fetch|convert|publish <workdir> | drop <names> | review"); process.exit(1); }
if (["fetch", "convert", "publish"].includes(mode)) fs.mkdirSync(work, { recursive: true });
const UA = "cuti2u-dataset-tool/1.0 (Malaysia travel hackathon project; one-off photo collection)";
const API = "https://en.wikipedia.org/w/api.php";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MAX_PER_PLACE = 3;
const SKIP_NAME = /(map|logo|flag|icon|locat|coat[_ ]of[_ ]arms|seal|emblem|diagram|plan|signature|stamp|banknote|coin|poster|commons-|wiki|symbol|insignia|chart|graph|panorama_?360|\.svg|\.gif|\.tif)/i;
const LICENCE_OK = /^(cc0|public domain|pd|cc by(-sa)? \d(\.\d)?( [a-z]+)?|cc-by(-sa)?-\d(\.\d)?)/i;

async function api(params) {
  const u = API + "?" + new URLSearchParams({ format: "json", formatversion: "2", origin: "*", ...params });
  for (let tries = 0; tries < 4; tries++) {
    const r = await fetch(u, { headers: { "user-agent": UA } });
    if (r.ok) return r.json();
    await sleep(1500 * (tries + 1));
  }
  throw new Error("api failed: " + u.slice(0, 160));
}
const strip = (html) => String(html || "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/\s+/g, " ").trim();
const titleOf = (url) => decodeURIComponent(String(url).split("/wiki/")[1] || "").replace(/_/g, " ").split("#")[0];

async function fetchAll() {
  const only = process.env.PHOTO_IDS ? new Set(process.env.PHOTO_IDS.split(",")) : null; // PHOTO_IDS=att-sgr-011,... fetches just those (for "add")
  const atts = JSON.parse(fs.readFileSync("../dataset/out/attractions.json", "utf8")).filter((a) => a.wiki_url && /en\.wikipedia\.org\/wiki\//.test(a.wiki_url) && (!only || only.has(a.id)));
  console.log("attractions with an English Wikipedia link:", atts.length);
  const out = [];
  for (let i = 0; i < atts.length; i += 20) {
    const batch = atts.slice(i, i + 20);
    const res = await api({ action: "query", titles: batch.map((a) => titleOf(a.wiki_url)).join("|"), prop: "pageimages|images", piprop: "name", imlimit: "max", redirects: "1" });
    const q = res.query || {};
    const alias = new Map(); // requested title -> final title
    for (const n of q.normalized || []) alias.set(n.from, n.to);
    for (const r of q.redirects || []) alias.set(r.from, r.to);
    const final = (t) => { let x = t; for (let k = 0; k < 4 && alias.has(x); k++) x = alias.get(x); return x; };
    const pages = new Map((q.pages || []).map((p) => [p.title, p]));
    for (const a of batch) {
      const p = pages.get(final(titleOf(a.wiki_url)));
      if (!p || p.missing) { out.push({ id: a.id, name: a.name.en || a.name, files: [], why: "page not found" }); continue; }
      const names = [...new Set([p.pageimage ? "File:" + p.pageimage : null, ...(p.images || []).map((x) => x.title)].filter(Boolean))].filter((f) => !SKIP_NAME.test(f)).slice(0, 10);
      out.push({ id: a.id, name: a.name.en || a.name, page: p.title, names });
    }
    await sleep(300);
  }
  // file details: size, licence, author
  const allNames = [...new Set(out.flatMap((o) => o.names || []))];
  const info = new Map();
  for (let i = 0; i < allNames.length; i += 40) {
    const res = await api({ action: "query", titles: allNames.slice(i, i + 40).join("|"), prop: "imageinfo", iiprop: "url|size|mime|extmetadata", iiurlwidth: "1280", iiextmetadatafilter: "Artist|LicenseShortName|LicenseUrl|ImageDescription|NonFree|Restrictions|AttributionRequired" });
    const norm = new Map(((res.query || {}).normalized || []).map((n) => [n.to, n.from]));
    for (const p of (res.query || {}).pages || []) { const ii = p.imageinfo?.[0]; if (ii) info.set(norm.get(p.title) || p.title, ii); }
    await sleep(300);
  }
  for (const o of out) {
    if (!o.names) continue;
    const files = [];
    for (const n of o.names) {
      const ii = info.get(n); if (!ii) continue;
      const m = ii.extmetadata || {};
      const lic = strip(m.LicenseShortName?.value);
      const why = !/^image\/(jpeg|png|webp)$/.test(ii.mime) ? "type" : ii.width < 900 || ii.height < 450 ? "small" : ii.width / ii.height < 0.9 || ii.width / ii.height > 2.4 ? "shape" : m.NonFree?.value ? "non-free" : !LICENCE_OK.test(lic) ? "licence: " + lic : null;
      if (why) continue;
      files.push({ file: n, thumb: ii.thumburl || ii.url, page: ii.descriptionurl, w: ii.width, h: ii.height, author: strip(m.Artist?.value).slice(0, 120) || "Unknown author", licence: lic, licence_url: m.LicenseUrl?.value || null, desc: strip(m.ImageDescription?.value).slice(0, 200) });
      if (files.length >= MAX_PER_PLACE) break;
    }
    o.files = files; delete o.names;
  }
  // download
  const dir = path.join(work, "orig"); fs.mkdirSync(dir, { recursive: true });
  let n = 0;
  for (const o of out) for (const [k, f] of o.files.entries()) {
    const dest = path.join(dir, `${o.id}-${k + 1}.img`); f.local = dest;
    if (fs.existsSync(dest)) continue;
    for (let tries = 0; tries < 4; tries++) {
      const r = await fetch(f.thumb, { headers: { "user-agent": UA } });
      if (r.ok) { fs.writeFileSync(dest, Buffer.from(await r.arrayBuffer())); n++; break; }
      await sleep(2000 * (tries + 1));
    }
    await sleep(250);
  }
  fs.writeFileSync(path.join(work, "candidates.json"), JSON.stringify(out, null, 1));
  const withPhotos = out.filter((o) => o.files.length);
  console.log(`places with at least one usable photo: ${withPhotos.length}/${out.length}; files: ${out.reduce((s, o) => s + o.files.length, 0)}; downloaded now: ${n}`);
}

async function convert() {
  const { chromium } = await import("@playwright/test");
  const cands = JSON.parse(fs.readFileSync(path.join(work, "candidates.json"), "utf8"));
  const pub = "public/images/places"; fs.mkdirSync(pub, { recursive: true });
  const sheets = path.join(work, "sheets"); fs.mkdirSync(sheets, { recursive: true });
  const b = await chromium.launch(); const page = await b.newPage();
  const tiles = [];
  for (const o of cands) for (const [k, f] of o.files.entries()) {
    if (!f.local || !fs.existsSync(f.local)) continue;
    const buf = fs.readFileSync(f.local);
    const mime = buf[0] === 0x89 ? "image/png" : buf.subarray(8, 12).toString() === "WEBP" ? "image/webp" : "image/jpeg";
    const src = `data:${mime};base64,` + buf.toString("base64");
    const r = await page.evaluate(async (src) => {
      const img = new Image(); img.src = src; await img.decode();
      const cut = (W, H, q) => { const c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d"); g.imageSmoothingQuality = "high";
        const s = Math.max(W / img.naturalWidth, H / img.naturalHeight), w = W / s, h = H / s; g.drawImage(img, (img.naturalWidth - w) / 2, (img.naturalHeight - h) / 2, w, h, 0, 0, W, H); return c.toDataURL("image/webp", q); };
      return { big: cut(960, 540, 0.78), small: cut(400, 225, 0.72) };
    }, src).catch(() => null);
    if (!r) { console.log("could not decode", f.file); continue; }
    const base = `${o.id}-${k + 1}`;
    fs.writeFileSync(path.join(pub, base + ".webp"), Buffer.from(r.big.split(",")[1], "base64"));
    fs.writeFileSync(path.join(pub, base + "-sm.webp"), Buffer.from(r.small.split(",")[1], "base64"));
    f.out = base; tiles.push({ id: o.id, name: o.name, k: k + 1, src: r.small, file: f.file });
  }
  fs.writeFileSync(path.join(work, "candidates.json"), JSON.stringify(cands, null, 1));
  // contact sheets: 4 x 4 tiles, each labelled with the place and the photo number
  await page.setViewportSize({ width: 1640, height: 1000 });
  for (let i = 0; i < tiles.length; i += 16) {
    const html = `<body style="margin:0;font:13px sans-serif;display:grid;grid-template-columns:repeat(4,400px);gap:10px;padding:10px;background:#222;color:#fff">${tiles.slice(i, i + 16).map((t) => `<div><img src="${t.src}" width="400" height="225" style="display:block"><div style="padding:3px 0">${t.id} #${t.k} · ${String(t.name).replace(/</g, "")}</div></div>`).join("")}</body>`;
    await page.setContent(html); await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(sheets, `sheet-${String(i / 16 + 1).padStart(2, "0")}.png`), fullPage: true });
  }
  await b.close();
  console.log(`converted ${tiles.length} photos; sheets: ${Math.ceil(tiles.length / 16)}`);
}

// Commons author fields can be a sentence ("This Photo was taken by X . Feel free..."): keep just the name.
const cleanAuthor = (a) => String(a).replace(/^This Photo was taken by\s+/i, "").replace(/^User:\s*/i, "").split(/\s+\.\s|\s+Original uploader|\s+\d{1,2}:\d{2}, /i)[0].trim().slice(0, 60) || "Unknown author";

// "add": like publish, but for a batch of NEW places: merges into the existing public/photos.json and removes only this batch's
// unapproved files (publish rewrites the whole file and deletes every file it does not list, so it is only for a full rebuild).
function add() {
  const cands = JSON.parse(fs.readFileSync(path.join(work, "candidates.json"), "utf8"));
  const ok = JSON.parse(fs.readFileSync(path.join(work, "approved.json"), "utf8"));
  const data = JSON.parse(fs.readFileSync("public/photos.json", "utf8"));
  let added = 0, removed = 0;
  for (const o of cands) {
    const keep = (ok[o.id] || []).map(Number);
    o.files.forEach((f, k) => {
      if (!f.out || keep.includes(k + 1)) return;
      for (const x of [f.out + ".webp", f.out + "-sm.webp"]) if (fs.existsSync(path.join("public/images/places", x))) { fs.unlinkSync(path.join("public/images/places", x)); removed++; }
    });
    const files = o.files.filter((f, k) => f.out && keep.includes(k + 1));
    if (files.length) { data[o.id] = files.map((f) => ({ src: `/images/places/${f.out}.webp`, sm: `/images/places/${f.out}-sm.webp`, author: cleanAuthor(f.author), licence: f.licence, licence_url: f.licence_url, source: f.page })); added += files.length; }
  }
  fs.writeFileSync("public/photos.json", JSON.stringify(data));
  console.log(`added ${added} photos; removed ${removed} unapproved files from this batch`);
}

function publish() {
  // approved.json: { "<id>": [1, 3], ... } photo numbers per place that a person checked; anything not listed is not published
  const cands = JSON.parse(fs.readFileSync(path.join(work, "candidates.json"), "utf8"));
  const ok = JSON.parse(fs.readFileSync(path.join(work, "approved.json"), "utf8"));
  const out = {};
  for (const o of cands) {
    const keep = (ok[o.id] || []).map(Number);
    const files = o.files.filter((f, k) => f.out && keep.includes(k + 1));
    if (files.length) out[o.id] = files.map((f) => ({ src: `/images/places/${f.out}.webp`, sm: `/images/places/${f.out}-sm.webp`, author: cleanAuthor(f.author), licence: f.licence, licence_url: f.licence_url, source: f.page }));
  }
  fs.writeFileSync("public/photos.json", JSON.stringify(out));
  // remove converted files that were not approved, so only approved photos are deployed
  const keepFiles = new Set(Object.values(out).flat().flatMap((p) => [p.src, p.sm].map((s) => path.basename(s))));
  let removed = 0;
  for (const f of fs.readdirSync("public/images/places")) if (!keepFiles.has(f)) { fs.unlinkSync(path.join("public/images/places", f)); removed++; }
  console.log(`published ${Object.keys(out).length} places, ${Object.values(out).flat().length} photos; removed ${removed} unapproved files`);
}

// Removes published photos without the original work folder: node scripts/photos.mjs drop att-kul-005-2,att-png-010-3
// (names as in docs/PHOTOS_REVIEW.md), then rewrites the review page.
function drop(list) {
  const data = JSON.parse(fs.readFileSync("public/photos.json", "utf8"));
  for (const name of list.split(",").map((s) => s.trim()).filter(Boolean)) {
    const id = name.replace(/-\d+$/, "");
    const before = (data[id] || []).length;
    data[id] = (data[id] || []).filter((p) => path.basename(p.src, ".webp") !== name);
    if (data[id].length === before) { console.log("not found:", name); continue; }
    if (!data[id].length) delete data[id];
    for (const f of [name + ".webp", name + "-sm.webp"]) fs.rmSync(path.join("public/images/places", f), { force: true });
    console.log("removed", name);
  }
  fs.writeFileSync("public/photos.json", JSON.stringify(data));
}
// docs/PHOTOS_REVIEW.md: every published photo with its thumbnail, credit and source, for a person to check.
function review() {
  const data = JSON.parse(fs.readFileSync("public/photos.json", "utf8"));
  const names = new Map(JSON.parse(fs.readFileSync("../dataset/out/attractions.json", "utf8")).map((a) => [a.id, a.name.en || a.name]));
  const esc = (s) => String(s).replace(/\|/g, "\\|").replace(/</g, "&lt;");
  const rows = Object.entries(data).flatMap(([id, list]) => list.map((p) => `| ${esc(names.get(id) || id)} | \`${path.basename(p.src, ".webp")}\` | <img src="../public${p.sm}" width="160"> | ${esc(p.author)} | ${esc(p.licence)} | [source](${p.source}) |`));
  const n = Object.values(data).flat().length;
  fs.writeFileSync("docs/PHOTOS_REVIEW.md", `# Place photos: review list

${n} photos for ${Object.keys(data).length} attractions, shown on attraction cards and in saved trips. Restaurants have no photos.

**Where they come from:** Wikimedia Commons files used on each attraction's English Wikipedia page, licensed CC0, public domain, CC BY or CC BY-SA only (no fair-use files). The app serves its own resized WebP copies (960x540 and 400x225), so users' browsers never contact Wikimedia. Every photo shows its author and licence, linked to the source page.

**How they were checked (3 Dec 2026):** 301 candidates were collected automatically (no maps, logos, flags, small or odd-shaped files). Each one was then looked at by eye; 89 were dropped: wrong place (for example a deer photo used on several pages, a Louisiana swamp on Setiu Wetlands, National Museum artefacts on Bujang Valley), maps, signs and plaques, old drawings, close-ups of people, duplicates. No candidate passed for Petronas Twin Towers, Jalan Alor or Armenian Street.

**To remove a photo:** from \`app/\` run \`node scripts/photos.mjs drop <name>[,<name>...]\` with names from the second column, then redeploy. This also rewrites this page.

| Place | Name | Photo | Author | Licence | Source |
|---|---|---|---|---|---|
${rows.join("\n")}
`);
  console.log("wrote docs/PHOTOS_REVIEW.md:", n, "photos");
}

if (mode === "drop") { drop(work); review(); }
else if (mode === "review") review();
else if (mode === "fetch") await fetchAll();
else if (mode === "convert") await convert();
else if (mode === "publish") publish();
else if (mode === "add") add();
else { console.error("unknown mode"); process.exit(1); }
