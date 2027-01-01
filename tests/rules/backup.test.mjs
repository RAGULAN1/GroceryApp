// The nightly backup (push-worker/src/jobs.js) copies every collection named in firestore.rules.
// Runs the real backup code against the emulator; the Cloudflare storage is a stand-in in memory.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { before, test } from "node:test";
import { backup, backupFile } from "../../push-worker/src/jobs.js";
import { OWNER, calls, seed, tryDelete } from "../setup/emulator.mjs";

const PHOTOS = ["productImages", "comboImages", "images", "deliveryProofs"]; // copied on Sundays only
const SUNDAY = Date.parse("2027-01-03T16:30:00Z"); // 10 PM in India
const MONDAY = Date.parse("2027-01-04T16:30:00Z");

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

function storage() {
  const m = new Map();
  return {
    put: async (k, v) => void m.set(k, v),
    get: async (k, type) => (!m.has(k) ? null : type === "stream" ? new Response(m.get(k)).body : m.get(k)),
    list: async ({ prefix }) => ({ keys: [...m.keys()].filter((k) => k.startsWith(prefix)).sort().map((name) => ({ name })) }),
    delete: async (k) => void m.delete(k),
  };
}

/** Runs one night's backup and gives the file the owner downloads, and how many requests it made. */
async function night(t, now) {
  t.mock.timers.enable({ apis: ["Date"], now });
  const env = { PROJECT_ID: "kadai-veedhi", SUBS: storage() };
  const from = calls.count;
  const { day } = await backup(env, "owner");
  const requests = calls.count - from;
  const { readable, write } = await backupFile(env, day);
  const [text] = await Promise.all([new Response(readable).text(), write()]);
  return { requests, saved: JSON.parse(text) };
}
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

test("the biggest night stays inside the free plan's 50 requests", async (t) => {
  const { requests } = await night(t, SUNDAY);
  assert.ok(requests + 1 <= 50, `${requests} + 1 for the Google login`);
  t.diagnostic(`requests on a Sunday: ${requests} + 1 for the Google login, of 50`);
});

test("shops' suppliers are in the backup even if Kadai Veedhi has none of its own", async (t) => {
  assert.equal(await tryDelete(OWNER, "suppliers/one"), 200);
  const { saved } = await night(t, MONDAY);
  assert.ok(has(saved, "shops/one/suppliers/one"), "shops/one/suppliers/one is missing");
});
