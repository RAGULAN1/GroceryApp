// The daily backup (push-worker/src/backup.js) copies every collection named in firestore.rules.
// Runs the real backup code against the emulator; the Cloudflare storage is a stand-in in memory.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { before, test } from "node:test";
import { OWNER, seed, tryDelete } from "../setup/emulator.mjs";
import { night } from "../setup/backup-night.mjs";

const PHOTOS = ["productImages", "comboImages", "images", "deliveryProofs"]; // copied on Sundays only
const SUNDAY = Date.parse("2027-01-03T06:00:00Z"); // 11:30 AM in India, the first of six runs
const MONDAY = Date.parse("2027-01-04T06:00:00Z");

/** Every collection in firestore.rules, with one place to save a record. New ones are picked up by themselves. */
function collectionsInRules() {
  const out = [];
  const parents = [];
  for (const line of readFileSync("firestore.rules", "utf8").split("\n")) {
    const m = line.match(/^( *)match \/(\S+) \{/);
    if (!m || /databases|=\*\*/.test(m[2])) continue;
    const depth = m[1].length;
    while (parents.length && parents.at(-1).depth >= depth) parents.pop();
    const path = [...parents.map((p) => p.path), m[2].replace(/\{\w+\}/g, "one")].join("/");
    parents.push({ depth, path: m[2].replace(/\{\w+\}/g, "one") });
    out.push({ path, id: path.split("/").at(-2) });
  }
  return out;
}
const ALL = collectionsInRules();

const has = (saved, path) => (saved[path.split("/").at(-2)] || []).some((r) => r.document?.name.endsWith(`/documents/${path}`));

before(() => Promise.all(ALL.map(({ path }) => seed(path, { mark: path }))));

test("the list of collections is read correctly from firestore.rules", () => {
  const paths = ALL.map((c) => c.path);
  for (const p of ["orders/one", "shops/one/bills/one", "shops/one/purchaseOrders/one", "shops/one/suppliers/one", "credit/one/entries/one", "users/one/codes/one"]) assert.ok(paths.includes(p), p);
});

test("Sunday: every collection is in the backup, photos too", async (t) => {
  const { saved } = await night(t, SUNDAY);
  assert.deepEqual(ALL.filter((c) => !has(saved, c.path)).map((c) => c.path), [], "missing from the backup");
});

test("other days: every collection except photos is in the backup", async (t) => {
  const { saved } = await night(t, MONDAY);
  assert.deepEqual(ALL.filter((c) => !PHOTOS.includes(c.id) && !has(saved, c.path)).map((c) => c.path), [], "missing from the backup");
  assert.deepEqual(PHOTOS.filter((id) => saved[id]), [], "photos only on Sundays");
});

test("no run makes more than 35 of the free plan's 50 requests, and photos are never in a run with other data", async (t) => {
  const { runs, mark } = await night(t, SUNDAY);
  assert.equal(mark.status, "complete");
  assert.ok(runs.length >= 2 && runs.length <= 6, `${runs.length} runs`);
  for (const r of runs) {
    assert.ok(r.requests <= 25, `${r.requests} requests, + Google login + 5 notifications`);
    assert.ok(r.ids.every((id) => PHOTOS.includes(id)) || !r.ids.some((id) => PHOTOS.includes(id)), r.ids.join());
  }
  t.diagnostic(`requests in each run: ${runs.map((r) => r.requests).join(", ")}`);
});

test("shops' suppliers are in the backup even if Kadai Veedhi has none of its own", async (t) => {
  assert.equal(await tryDelete(OWNER, "suppliers/one"), 200);
  const { saved } = await night(t, MONDAY);
  assert.ok(has(saved, "shops/one/suppliers/one"), "shops/one/suppliers/one is missing");
});
