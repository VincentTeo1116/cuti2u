// Travel-style quiz logic (R32): PURE functions, no DOM and no imports, so node:test can run them.
// Axis values are in [-1, 1]; 0 means "no preference / not asked". A style never touches the safety filters (halal, vegetarian, allergens).

// neg = what -1 means, pos = what +1 means (English keys, translated by the UI).
export const AXES = {
  pace: { neg: "Slow traveller", pos: "Packed-itinerary fan", left: "Slow and relaxed", right: "Packed with sights" },
  social: { neg: "Quiet-spot seeker", pos: "Lively-scene lover", left: "Quiet places", right: "Lively places" },
  nature: { neg: "Heritage lover", pos: "Nature lover", left: "History and culture", right: "Nature and outdoors" },
  adventure: { neg: "Comfort-first traveller", pos: "Adventurer", left: "Comfortable", right: "Adventurous" },
  spend: { neg: "Budget-smart", pos: "Treat-yourself", left: "Budget", right: "Treat myself" },
  food: { neg: "Classic-flavours fan", pos: "Food adventurer", left: "Familiar food", right: "Adventurous food" },
  plan: { neg: "Planner", pos: "Go-with-the-flow", left: "Planned", right: "Spontaneous" },
};
export const AXIS_KEYS = Object.keys(AXES);

// Small seeded generator so tests are repeatable. The app uses Math.random.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function shuffle(list, rng) { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// Random but balanced: every axis is asked at least once (otherwise an axis could stay unmeasured), with at least 2 food and 3 place questions.
export function pickQuestions(bank, n = 8, rng = Math.random) {
  const axes = [...new Set(bank.map((q) => q.axis))];
  const size = Math.max(axes.length, Math.min(n, bank.length));
  for (let attempt = 0; attempt < 200; attempt++) {
    const chosen = axes.map((ax) => { const pool = bank.filter((q) => q.axis === ax); return pool[Math.floor(rng() * pool.length)]; });
    const rest = shuffle(bank.filter((q) => !chosen.includes(q)), rng);
    const picked = shuffle([...chosen, ...rest.slice(0, size - chosen.length)], rng);
    const food = picked.filter((q) => q.kind === "food").length;
    if (food >= 2 && picked.length - food >= 3) return picked;
  }
  return shuffle(bank, rng).slice(0, size); // unreachable with the real bank; keeps the function total
}

// The optional deeper round: n more questions from those not asked yet, aimed where the first answers say least.
// An axis is "unsure" when it has few answers, or its answers cancel out or were "either". Ranking: fewest answers first, then weakest score, then random.
// At most 2 extra questions per axis. Returns fewer than n only when the bank has no unasked questions left. The first round is never repeated.
export function pickDeeper(bank, answers, n = 6, rng = Math.random) {
  const asked = {}, sum = {};
  for (const ax of AXIS_KEYS) { asked[ax] = 0; sum[ax] = 0; }
  for (const q of bank) if (Object.prototype.hasOwnProperty.call(answers, q.id) && [-1, 0, 1].includes(answers[q.id])) { asked[q.axis] += 1; sum[q.axis] += answers[q.id]; }
  const pools = {};
  for (const ax of AXIS_KEYS) pools[ax] = shuffle(bank.filter((q) => q.axis === ax && !Object.prototype.hasOwnProperty.call(answers, q.id)), rng);
  const extra = {}; for (const ax of AXIS_KEYS) extra[ax] = 0;
  const tie = Object.fromEntries(AXIS_KEYS.map((ax) => [ax, rng()]));
  const out = [];
  while (out.length < n) {
    const open = AXIS_KEYS.filter((ax) => pools[ax].length && extra[ax] < 2);
    if (!open.length) break;
    open.sort((a, b) => (asked[a] + extra[a]) - (asked[b] + extra[b]) || Math.abs(sum[a]) - Math.abs(sum[b]) || tie[a] - tie[b]);
    const ax = open[0]; out.push(pools[ax].shift()); extra[ax] += 1;
  }
  return shuffle(out, rng);
}

// answers: { questionId: -1 | 0 | 1 } (0 = "either / not sure"). Returns { style, asked } where asked[axis] = number of answers on that axis.
// Shrinkage sum/(n+1): one answer gives +-0.5, two agreeing answers +-0.67. A single answer is weak evidence, so it moves the ranking only a little.
export function scoreAnswers(bank, answers) {
  const sum = {}, asked = {};
  for (const ax of AXIS_KEYS) { sum[ax] = 0; asked[ax] = 0; }
  for (const q of bank) {
    if (!Object.prototype.hasOwnProperty.call(answers, q.id)) continue;
    const v = answers[q.id];
    if (v !== -1 && v !== 0 && v !== 1) continue;
    sum[q.axis] += v; asked[q.axis] += 1;
  }
  const style = {};
  for (const ax of AXIS_KEYS) style[ax] = Math.round((sum[ax] / (asked[ax] + 1)) * 100) / 100;
  return { style, asked };
}

// The strongest preferences, strongest first: [{ axis, dir: -1 | 1, label (English key), strength }]
export function poles(style, min = 0.3) {
  if (!style) return [];
  return AXIS_KEYS.map((ax) => ({ axis: ax, v: Number(style[ax]) || 0 }))
    .filter((x) => Math.abs(x.v) >= min)
    .sort((a, b) => Math.abs(b.v) - Math.abs(a.v))
    .map((x) => ({ axis: x.axis, dir: x.v < 0 ? -1 : 1, label: x.v < 0 ? AXES[x.axis].neg : AXES[x.axis].pos, strength: Math.abs(x.v) }));
}

// English key for the headline: the two strongest poles, or a neutral title when nothing stands out.
export function headline(style) {
  const p = poles(style).slice(0, 2).map((x) => x.label);
  return p.length ? p : ["Easygoing explorer"];
}

export const hasStyle = (style) => !!style && AXIS_KEYS.some((ax) => Math.abs(Number(style[ax]) || 0) > 0);
