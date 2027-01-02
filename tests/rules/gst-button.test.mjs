// Step A2: GST on / off (COMMON_APP_PLAN.md). Only the shop admin and the Super Admin, and every change is in the log.
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { gstStamp, validGstin } from "../../lib/gstMode.js";
import { fetchGstLog, fetchShop, saveGst, updateMyShop } from "../../lib/shops.js";
import { OWNER, as, peek, peekAll, tryCommit, tryCreate, tryDelete, tryRead, tryUpdate } from "../setup/emulator.mjs";
import { makeShop, makeTeam, orderOf, placeOrder } from "../setup/shops.mjs";

const A = "33AAAAA0000A1Z5";
const B = "33BBBBB1111B1Z6";
const on = (gstin) => ({ gstMode: "regular", gstin });
const off = (gstin) => ({ gstMode: "off", gstin });
const at = () => new Date().toISOString();
/** The same save as the app's, so that one part at a time can be made wrong. */
const change = (who, id, old, next, { shop = {}, log = {}, time = at(), logId = time } = {}) =>
  tryCommit(who, [
    { update: `shops/${id}`, data: { gstMode: next.gstMode, gstin: next.gstin, updatedAt: time, ...shop } },
    { create: `shops/${id}/gstLog/${logId}`, data: { at: time, by: who === OWNER ? "owner" : "shop", oldMode: old.gstMode, oldGstin: old.gstin, newMode: next.gstMode, newGstin: next.gstin, ...log } },
  ]);

before(async () => {
  await Promise.all([makeShop("s1"), makeShop("s2", { gstin: A }), makeShop("other"), makeShop("wrong", { gstin: "33ABC" }), makeShop("r1"), makeShop("r2", { gstin: A }), makeShop("sup"), makeShop("lock", { perms: ["orders", "billing"] })]);
  await makeTeam("mgr", "r1", ["settings", "settings:edit", "billing"]);
});

test("the form of a GSTIN", () => {
  for (const x of [A, B, "29ABCDE1234F2Z5", "33ABCDE1234FAZK"]) assert.ok(validGstin(x), x);
  for (const x of ["", undefined, "33AAAAA0000A1Z", `${A}1`, "33aaaaa0000a1z5", "3AAAAAA0000A1Z5", "33AAAAA0000A0Z5", "33AAAAA0000A1X5", ` ${A}`, `${A}\n`]) assert.ok(!validGstin(x), String(x));
});

test("on, off and on again: the GSTIN and the product rates are still there, and each change is in the log", async () => {
  const rice = await peek("shops/s1/products/rice");
  for (const [next, stamp] of [[on(A), on(A)], [off(A), off("")], [on(A), on(A)]]) {
    const saved = await as("s1", () => saveGst("s1", next));
    assert.deepEqual([saved.gstMode, saved.gstin], [next.gstMode, A]);
    assert.deepEqual(gstStamp(await fetchShop("s1")), { gstMode: stamp.gstMode, shopGstin: stamp.gstin });
  }
  assert.deepEqual(await peek("shops/s1/products/rice"), rice);
  assert.equal((await peek("shops/s1")).legacyGstin, "", "kept once, at the first change");
  const log = await as("s1", () => fetchGstLog("s1"));
  assert.deepEqual(log.map((x) => [x.by, x.oldMode, x.oldGstin, x.newMode, x.newGstin]), [["shop", "off", A, "regular", A], ["shop", "regular", A, "off", A], ["shop", "off", "", "regular", A]]);
});

test("a shop from before this step: with a GSTIN it is on, and it can turn off", async () => {
  await as("s2", () => saveGst("s2", off(A)));
  const s = await peek("shops/s2");
  assert.deepEqual([s.gstMode, s.gstin, s.legacyGstin], ["off", A, undefined]);
  await as("s2", () => updateMyShop({ about: "hello", gstin: "" }));
  assert.equal((await peek("shops/s2")).gstin, A, "the other settings never touch GST");
});

test("the Super Admin may do it too", async () => {
  await as(OWNER, () => saveGst("sup", on(B), "owner"));
  assert.equal((await peek("shops/sup")).gstMode, "regular");
  assert.equal((await as("sup", () => fetchGstLog("sup")))[0].by, "owner");
  await assert.rejects(as(OWNER, () => saveGst("sup", on("33BAD"), "owner")), "a wrong GSTIN is refused for everyone");
  await assert.rejects(as(OWNER, () => saveGst("sup", off(B), "shop")), "the log must say who it was");
});

test("rules: a wrong GSTIN, a wrong type and a change without its log are refused", async () => {
  const O = off("");
  for (const no of ["", "33AAAAA0000A1Z", "33AAAAA0000A1X5", "hello"]) assert.equal(await change("r1", "r1", O, on(no)), 403, no);
  assert.equal(await change("r1", "r1", O, { gstMode: "composition", gstin: A }), 403, "not ready yet");
  assert.equal(await change("r1", "r1", O, { gstMode: "off", gstin: "33BAD" }), 403);
  assert.equal(await tryUpdate("r1", "shops/r1", { ...on(A), updatedAt: at() }), 403, "no log");
  for (const log of [{ by: "owner" }, { oldGstin: B }, { oldMode: "regular" }, { newMode: "off" }, { newGstin: B }, { at: "2026-01-01T00:00:00.000Z" }, { more: "x" }]) assert.equal(await change("r1", "r1", O, on(A), { log }), 403, JSON.stringify(log));
  assert.equal(await change("r1", "r1", O, on(A), { logId: "2026-01-01T00:00:00.000Z" }), 403);
  assert.equal(await change("r1", "r1", O, on(A), { shop: { status: "approved", planPaidUntil: "2030-01-01" } }), 403, "nothing else with it");
  assert.equal(await change("r1", "r1", O, on(A)), 200, "the right way");
  assert.equal(await tryUpdate("r1", "shops/r1", { gstin: B }), 403, "later a GSTIN alone also needs its log");
  assert.equal(await tryUpdate("r1", "shops/r1", { gstin: "" }), 403);
});

test("rules: team, buyer and another shop are refused; so is the shop without the settings tick", async () => {
  for (const who of ["mgr", "buyer1", "other", null]) {
    assert.notEqual(await change(who, "r2", on(A), off(A)), 200, String(who));
    assert.notEqual(await tryUpdate(who, "shops/r2", { gstin: B }), 200);
  }
  const r1 = await peek("shops/r1");
  assert.equal(await change("mgr", "r1", on(A), off(A)), 403, "the team of this shop");
  assert.equal(await tryUpdate("mgr", "shops/r1", { about: "team may change this", gstin: r1.gstin }), 200);
  assert.equal(await change("lock", "lock", off(""), on(A)), 403);
  assert.equal(await change("r2", "r2", on(A), off(A)), 200);
});

test("rules: the log is private and is never changed or deleted", async () => {
  const [line] = await peekAll("shops/r1/gstLog");
  const path = `shops/r1/gstLog/${line.id}`;
  for (const who of ["r1", OWNER]) assert.equal(await tryRead(who, path), 200);
  for (const who of ["mgr", "buyer1", "other", null]) assert.notEqual(await tryRead(who, path), 200, String(who));
  for (const who of ["r1", "mgr", OWNER]) {
    assert.equal(await tryUpdate(who, path, { newGstin: B }), 403);
    assert.equal(await tryDelete(who, path), 403);
  }
  const time = at();
  assert.equal(await tryCreate("r1", "shops/r1/gstLog", time, { at: time, by: "shop", oldMode: "off", oldGstin: "", newMode: "regular", newGstin: A }), 403, "a line without a change");
});

test("a shop with an old wrong GSTIN still opens and closes, and can turn GST off", async () => {
  assert.equal(await tryUpdate("wrong", "shops/wrong", { open: false, updatedAt: at() }), 200);
  assert.equal(await tryUpdate("wrong", "shops/wrong", { about: "x", gstin: "33ABC" }), 200, "an older open page");
  await assert.rejects(as("wrong", () => saveGst("wrong", on("33ABC"))));
  await as("wrong", () => saveGst("wrong", off("33ABC")));
  await as("wrong", () => saveGst("wrong", on(B)));
  const s = await peek("shops/wrong");
  assert.deepEqual([s.gstMode, s.gstin, s.legacyGstin], ["regular", B, "33ABC"]);
});

test("two phones change it together: the second is told, nothing is mixed", async () => {
  await makeShop("two");
  const r = await as("two", () => Promise.allSettled([saveGst("two", on(A)), saveGst("two", on(B))]));
  const good = r.filter((x) => x.status === "fulfilled");
  assert.equal(good.length, 1);
  assert.equal((await peek("shops/two")).gstin, good[0].value.gstin);
  assert.equal((await peekAll("shops/two/gstLog")).length, 1);
});

test("an order carries GST only while it is on, also when the GSTIN is kept", async () => {
  await makeShop("ord", { gstin: A, gstMode: "off" });
  const go = (id, more) => placeOrder("buyer1", id, orderOf("buyer1", "ord", more));
  assert.equal(await go("g1", { gstMode: "off", shopGstin: "" }), 200);
  assert.equal(await go("g2", { gstMode: "regular", shopGstin: A }), 403);
  await as("ord", () => saveGst("ord", on(A)));
  assert.equal(await go("g3", { gstMode: "regular", shopGstin: A }), 200);
  assert.equal(await go("g4", { gstMode: "off", shopGstin: "" }), 403);
});

test("a new shop that signs up itself cannot send a wrong GSTIN or turn GST on", async () => {
  const sign = (id, more) => tryCreate(id, "shops", id, { ownerUid: id, status: "pending", createdBy: "self", createdAt: at(), shopName: "New", ...more });
  assert.equal(await sign("n1", { gstin: "33BAD" }), 403);
  assert.equal(await sign("n1", { gstMode: "regular", gstin: A }), 403);
  assert.equal(await sign("n1", { gstin: "" }), 200);
  assert.equal(await sign("n2", { gstin: A }), 200);
});
