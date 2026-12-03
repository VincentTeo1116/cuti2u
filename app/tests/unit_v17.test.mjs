// A question that names one of our places but no state takes the state from the place (src/lib/placeref.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { regionFromNames, aliases } from "../src/lib/placeref.js";

const ROWS = [
  { region: "SGR", names: ["Zoo Negara (National Zoo)", "Zoo Negara", "马来西亚国家动物园"] },
  { region: "SGR", names: ["Batu Caves", "Batu Caves", "黑风洞"] },
  { region: "MLK", names: ["Pulau Besar", "Pulau Besar", "大岛"] },
  { region: "JHR", names: ["Pulau Besar", "Pulau Besar", "大岛"] },
  { region: "KUL", names: ["Petaling Street (Chinatown)", "Jalan Petaling", "茨厂街"] },
  { region: "KDH", names: ["Langkawi SkyCab and Sky Bridge", "Langkawi SkyCab", "兰卡威缆车"] },
  { region: "PNG", names: ["Batu Ferringhi Beach", "Pantai Batu Ferringhi", "峇都丁宜海滩"] },
];

test("a named place in one state gives that state (English, Malay, Chinese)", () => {
  assert.equal(regionFromNames("Tell me about Zoo Negara", ROWS).region, "SGR");
  assert.equal(regionFromNames("how to get to the national zoo?", ROWS).region, "SGR");
  assert.equal(regionFromNames("我想去马来西亚国家动物园", ROWS).region, "SGR");
  assert.equal(regionFromNames("国家动物园 开放时间", ROWS).region, "SGR");
  assert.equal(regionFromNames("is Batu Caves open on Sunday", ROWS).region, "SGR");
  assert.equal(regionFromNames("Langkawi SkyCab ticket price", ROWS).region, "KDH");
});

test("ambiguous or generic names never decide the state", () => {
  assert.equal(regionFromNames("Pulau Besar day trip", ROWS), null); // Melaka and Johor
  assert.equal(regionFromNames("best beach for sunset", ROWS), null);
  assert.equal(regionFromNames("Chinatown food", ROWS), null); // "chinatown" alone is generic
  assert.equal(regionFromNames("Zoo Negara then Batu Ferringhi Beach", ROWS), null); // two states: ask
  assert.equal(regionFromNames("", ROWS), null);
});

test("aliases: brackets and 'and' split a name; short or generic parts are dropped", () => {
  assert.deepEqual(aliases("Zoo Negara (National Zoo)").sort(), ["national zoo", "zoo negara", "zoo negara national zoo"]);
  assert.ok(aliases("Langkawi SkyCab and Sky Bridge").includes("langkawi skycab"));
  assert.ok(!aliases("Petaling Street (Chinatown)").includes("chinatown"));
});

test("namedIn: the places named inside one state, for pinning them first", async () => {
  const { namedIn } = await import("../src/lib/placeref.js");
  const rows = [{ id: "a1", region: "SGR", names: ["Zoo Negara (National Zoo)"] }, { id: "a2", region: "SGR", names: ["Batu Caves"] }, { id: "b1", region: "PNG", names: ["Penang Hill"] }];
  assert.deepEqual(namedIn("Zoo Negara and Batu Caves in Selangor", rows, "SGR").sort(), ["a1", "a2"]);
  assert.deepEqual(namedIn("Selangor for 2 days", rows, "SGR"), []);
  assert.deepEqual(namedIn("Penang Hill", rows, "SGR"), []);
});
