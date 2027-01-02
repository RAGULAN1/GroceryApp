// Step A1: every bill and order keeps the GST details it was made with (COMMON_APP_PLAN.md).
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { billHtml, billText, orderBill, orderHeader, shopHeader } from "../../lib/billPrint.js";
import { fetchBills, offlineBills, saveBill, syncOfflineBills } from "../../lib/bills.js";
import { gstStamp } from "../../lib/gstMode.js";
import { adminUpdateShop, fetchMyShop, fetchShop, fetchShopOrders, saveGst, updateMyShop } from "../../lib/shops.js";
import { fetchStoreSettings, saveStoreSettings } from "../../lib/storeSettings.js";
import { OWNER, as, peek, seed, tryUpdate } from "../setup/emulator.mjs";
import { makeShop, makeTeam, orderOf, placeOrder } from "../setup/shops.mjs";

const A = "33AAAAA0000A1Z5";
const B = "33BBBBB1111B1Z6";
const LINE = { name: "Ponni Rice", unit: "per kg", price: "60", qty: 2, gstRate: "5", hsn: "1006" };
const DAY0 = "2026-01-01";
const store = new Map();
globalThis.localStorage ??= { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, String(v)), removeItem: (k) => void store.delete(k) };

// as the GST box saves it (Shop settings; Admin -> Shops -> Edit)
const setGstin = (id, gstin, by) => saveGst(id, { gstMode: gstin ? "regular" : "off", gstin }, by);

const html = (b, shop) => billHtml({ title: "Bill", number: b.id, date: b.createdAt, shop: shopHeader(shop, null, b), customer: {}, items: b.items, subtotal: b.subtotal, discount: b.discount, total: b.total, payment: b.payment }, "a4");

before(async () => {
  await Promise.all([makeShop("plain"), makeShop("gst", { gstin: A }), makeShop("old", { gstin: A }), makeShop("off1", { gstin: A }), makeShop("rules", { gstin: A }), makeShop("adm", { gstin: "" }), makeShop("ord", { gstin: A }), makeShop("ord2")]);
  await makeTeam("mgr", "rules", ["settings", "settings:edit"]);
});

test("a counter bill keeps its GSTIN: change it, add it, remove it, and print again", async () => {
  for (const [id, first, changes] of [["gst", A, [B, ""]], ["plain", "", [A, B]]]) {
    let shop = await as(id, fetchMyShop);
    const made = await as(id, () => saveBill(id, { lines: [LINE], payment: "cash", ...gstStamp(shop) }));
    const paper = html(made, shop);
    assert.equal(paper.includes("Tax Invoice"), !!first, id);
    assert.equal((await peek(`shops/${id}/bills/${made.id}`)).shopGstin, first);
    for (const g of changes) {
      shop = await as(id, () => setGstin(id, g));
      assert.equal(shop.gstin, g);
      const [again] = await as(id, () => fetchBills(id, DAY0));
      assert.equal(html(again, shop), paper, `${id} after ${g || "removing"}`);
    }
  }
});

test("a bill from before this step uses the shop's GSTIN of that time, also after two changes", async () => {
  await seed("shops/old/bills/B-00001", { billNo: 1, createdAt: "2026-12-20T05:30:00.000Z", items: JSON.stringify([{ ...LINE, price: 60 }]), subtotal: 120, discount: 0, total: 120, payment: "cash", status: "paid" });
  const read = async () => html((await as("old", () => fetchBills("old", DAY0)))[0], await as("old", fetchMyShop));
  const paper = await read();
  assert.ok(paper.includes(A));
  await as("old", () => updateMyShop({ about: "no GST change" }));
  assert.equal((await peek("shops/old")).legacyGstin, undefined, "nothing saved when the GSTIN stays the same");
  for (const g of [B, ""]) {
    await as("old", () => setGstin("old", g));
    assert.equal(await read(), paper);
    assert.equal((await peek("shops/old")).legacyGstin, A);
  }
});

test("a bill made without internet keeps the GSTIN of when it was made, not of when it is uploaded", async () => {
  const shop = await as("off1", fetchMyShop);
  Object.defineProperty(globalThis.navigator, "onLine", { value: false, configurable: true });
  const made = await saveBill("off1", { lines: [LINE], payment: "cash", ...gstStamp(shop) });
  Object.defineProperty(globalThis.navigator, "onLine", { value: true, configurable: true });
  assert.equal(made.offline, true);
  const later = await as("off1", () => setGstin("off1", B));
  assert.ok(html(offlineBills("off1")[0], later).includes(A), "while it waits");
  assert.equal(await as("off1", () => syncOfflineBills("off1")), 1);
  const [up] = await as("off1", () => fetchBills("off1", DAY0));
  assert.equal(up.shopGstin, A);
  assert.ok(html(up, later).includes(A));
});

test("Admin changes a shop's GSTIN: the old one is remembered once", async () => {
  await as(OWNER, () => setGstin("adm", A, "owner"));
  assert.equal((await peek("shops/adm")).legacyGstin, "");
  await as(OWNER, () => adminUpdateShop("adm", { about: "x", gstin: "" }));
  assert.equal((await peek("shops/adm")).gstin, A, "the other settings never change the GSTIN");
  await as(OWNER, () => setGstin("adm", B, "owner"));
  assert.equal((await peek("shops/adm")).legacyGstin, "");
});

test("rules: the remembered GSTIN must be the true old one, and nobody of the shop changes it again", async () => {
  const go = (who, data) => tryUpdate(who, "shops/rules", data);
  assert.equal(await go("rules", { legacyGstin: B }), 403, "without a GSTIN change");
  assert.equal(await go("rules", { gstin: B, legacyGstin: "" }), 403, "not the true old one");
  assert.equal(await go("mgr", { gstin: B, legacyGstin: B }), 403);
  assert.equal(await go("stranger", { gstin: B, legacyGstin: A }), 403);
  assert.equal(await go("rules", { about: "x" }), 200, "other settings");
  assert.equal(await go("mgr", { gstin: B, legacyGstin: A }), 403, "since step A2 the team never changes GST");
  assert.equal(await go("mgr", { about: "y", gstin: A }), 200, "an older open page sends the same GSTIN with the other settings");
  assert.equal(await go("rules", { gstin: B, legacyGstin: A }), 200);
  for (const legacyGstin of [B, ""]) assert.equal(await go("rules", { gstin: A, legacyGstin }), 403, "only once");
  assert.equal(await go("rules", { gstin: A }), 200);
});

test("rules: an open old website can still save a GSTIN", async () => {
  await makeShop("oldpage", { gstin: A });
  assert.equal(await tryUpdate("oldpage", "shops/oldpage", { gstin: B }), 200);
});

test("an order keeps the shop's GST details, for the shop, the buyer and Admin", async () => {
  const stamp = gstStamp(await fetchShop("ord"));
  assert.deepEqual(stamp, { gstMode: "regular", shopGstin: A });
  const items = JSON.stringify([{ ...LINE, id: "ord~rice", shopId: "ord" }]);
  assert.equal(await placeOrder("buyer1", "o1", orderOf("buyer1", "ord", { ...stamp, items })), 200);
  const papers = async () => {
    const [o] = await as("ord", () => fetchShopOrders("ord"));
    const shop = await as("ord", fetchMyShop);
    return [billHtml(orderBill(o, shopHeader(shop, null, o)), "a4"), billText(orderBill(o, orderHeader({ ...o, shopId: "ord", shopName: "Shop ord" }, {})))];
  };
  const first = await papers();
  for (const x of first) assert.ok(x.includes(A));
  await as("ord", () => setGstin("ord", B));
  assert.deepEqual(await papers(), first);
  // the buyer's copy of an order from before this step: as it was, without GST
  assert.ok(!billText(orderBill({ id: "x", items: [LINE], shopId: "ord", shopName: "S" }, orderHeader({ shopId: "ord", shopName: "S" }, {}))).includes("GST"));
});

test("rules: an order's GST details must be the shop's own; an order without them is accepted", async () => {
  const at = (id, more, shop = "gst2") => placeOrder("buyer1", id, orderOf("buyer1", shop, more));
  await makeShop("gst2", { gstin: A });
  assert.equal(await at("r1", {}), 200, "an open old website");
  assert.equal(await at("r2", { gstMode: "regular", shopGstin: A }), 200);
  assert.equal(await at("r3", { gstMode: "regular", shopGstin: B }), 403);
  assert.equal(await at("r4", { gstMode: "off", shopGstin: "" }), 403);
  assert.equal(await at("r5", { gstMode: "regular" }), 403);
  assert.equal(await at("r6", { shopGstin: A }), 403);
  assert.equal(await at("r7", { gstMode: "off", shopGstin: "" }, "ord2"), 200);
  assert.equal(await at("r8", { gstMode: "regular", shopGstin: A }, "ord2"), 403);
  assert.equal(await tryUpdate("gst2", "orders/r2", { shopGstin: B }), 403, "the shop cannot change it later");
  assert.equal(await tryUpdate("buyer1", "orders/r2", { shopGstin: B }), 403);
});

test("Kadai Veedhi's own orders: the same", async () => {
  const own = (id, more) => {
    const { shopId, shopName, deliveryBy, ...o } = orderOf("buyer1", "x");
    return placeOrder("buyer1", id, { ...o, ...more });
  };
  assert.equal(await own("k0", { gstMode: "off", shopGstin: "" }), 200, "no settings saved yet");
  const old = { id: "k", items: [LINE], total: 120 };
  const text = (s, o = old) => billText(orderBill(o, orderHeader(o, s)));
  await seed("settings/store", { shopName: "Kadai Veedhi", gstin: "" });
  const first = text(await fetchStoreSettings());
  const s = await as(OWNER, async () => saveStoreSettings({ ...(await fetchStoreSettings()), gstin: A }));
  assert.equal(text(s), first, "an old order stays without GST");
  assert.equal(await own("k1", { gstMode: "regular", shopGstin: A }), 200);
  assert.equal(await own("k2", { gstMode: "regular", shopGstin: B }), 403);
  assert.ok(text(s, { ...old, ...gstStamp(s) }).includes(A));
  const s2 = await as(OWNER, () => saveStoreSettings({ ...s, gstin: B }));
  assert.equal(text(s2), first);
  assert.ok(text(s2, { ...old, ...gstStamp(s) }).includes(A));
});
