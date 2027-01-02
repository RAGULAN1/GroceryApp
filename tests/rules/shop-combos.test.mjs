// Combos of each shop (agreed 2 January 2027, COMMON_APP_PLAN.md step K2).
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { checkOrder, sourceOf } from "../../push-worker/src/jobs.js";
import { billHtml, gstSummary, orderBill, shopHeader } from "../../lib/billPrint.js";
import { comboOf, linesOf } from "../../lib/comboLines.js";
import { acceptShopOrder } from "../../lib/orderStock.js";
import { checkShopOrder } from "../../lib/orderCheck.js";
import { freshCartItems } from "../../lib/reorder.js";
import { comboToProduct, deleteShopCombo, fetchActiveCombos, fetchShopCombos, saveShopCombo } from "../../lib/shopCombos.js";
import { fetchListings, fetchShopOrders } from "../../lib/shops.js";
import { OWNER, as, peek, peekAll, seed, tryCreate, tryDelete, tryRead, tryUpdate } from "../setup/emulator.mjs";
import { FULL, makeShop, makeTeam, orderOf, placeOrder } from "../setup/shops.mjs";

const RAW = { name: "Pack", nameTa: "", items: JSON.stringify([{ id: "rice", qty: 2 }, { id: "soap", qty: 1 }]), price: 140, active: true, createdAt: "2027-01-02T00:00:00.000Z" };
const PACK = { name: "Pongal pack", items: [{ id: "rice", qty: 2 }, { id: "soap", qty: 1 }], price: 140 };
let combo, listings, line;

before(async () => {
  await Promise.all([makeShop("s1", { gstin: "33AAAAA0000A1Z5" }), makeShop("s2"), makeShop("wait", { status: "pending" })]);
  await makeTeam("manager", "s1", FULL);
  combo = await as("s1", () => saveShopCombo("s1", PACK));
  listings = await fetchListings("s1");
  line = { ...comboToProduct(combo, comboOf(combo, listings), { id: "s1", shopName: "Shop s1" }), qty: 2 };
});
const orderWith = (items, more = {}) => orderOf("buyer1", "s1", { items: JSON.stringify(items), total: 310, ...more });

test("the shop admin makes, changes and removes a combo; wrong ones are refused", async () => {
  await as("s1", async () => {
    await assert.rejects(saveShopCombo("s1", { ...PACK, name: " " }), /name/);
    await assert.rejects(saveShopCombo("s1", { ...PACK, items: [{ id: "rice", qty: 1 }] }), /2 items/);
    await assert.rejects(saveShopCombo("s1", { ...PACK, price: "" }), /price/);
    const c = await saveShopCombo("s1", { ...PACK, name: "Gone" });
    await saveShopCombo("s1", { ...c, active: false });
    assert.deepEqual((await fetchShopCombos("s1")).map((x) => [x.name, x.active]), [["Gone", false], ["Pongal pack", true]]);
    assert.deepEqual((await fetchActiveCombos("s1")).map((x) => x.name), ["Pongal pack"]);
    await deleteShopCombo("s1", c);
  });
  assert.ok((await peekAll("bin")).some((b) => b.kind === "Combo" && b.label === "Gone"));
});

test("rules: only that shop's own admin and the Super Admin change combos", async () => {
  await seed("shops/s1/combos/combo_9", { ...RAW, active: false });
  for (const who of ["manager", "buyer1", "s2", "wait", null]) {
    assert.equal(await tryCreate(who, "shops/s1/combos", "combo_1", RAW), 403, String(who));
    assert.equal(await tryUpdate(who, `shops/s1/combos/${combo.id}`, { price: 1 }), 403, String(who));
    assert.equal(await tryDelete(who, `shops/s1/combos/${combo.id}`), 403, String(who));
    if (who !== "manager") assert.equal(await tryRead(who, "shops/s1/combos"), 403, `${who} cannot see the ones that are off`);
  }
  assert.equal(await tryRead("manager", "shops/s1/combos"), 200);
  assert.equal(await tryCreate("wait", "shops/wait/combos", "combo_1", RAW), 403);
  assert.equal(await tryCreate(OWNER, "shops/s2/combos", "combo_1", RAW), 200);
  for (const bad of [{ price: 0 }, { price: -1 }, { price: "10" }, { name: "" }, { items: [] }, { active: "yes" }, { extra: 1 }]) assert.equal(await tryCreate("s1", "shops/s1/combos", "combo_2", { ...RAW, ...bad }), 403, JSON.stringify(bad));
  assert.equal(await tryCreate("s1", "shops/s1/combos", "rice", RAW), 403);
});

test("the price: the parts add up to the combo price, and it follows the stock", () => {
  const v = comboOf(combo, listings);
  assert.deepEqual([v.total, v.price, v.save, v.max, v.ok], [155, 140, 15, 5, true]);
  for (const price of [100, 99.99, 1, 33.33]) assert.equal(Math.round(comboOf({ ...combo, price }, listings).lines.reduce((s, l) => s + l.amount, 0) * 100), Math.round(price * 100));
  const change = (id, more) => comboOf(combo, listings.map((l) => (l.id === id ? { ...l, ...more } : l))).ok;
  assert.equal(change("rice", { stockQty: 1 }), false, "2 kg needed, 1 left");
  assert.equal(change("rice", { stockQty: 2 }), true);
  assert.equal(change("soap", { inStock: false }), false);
  assert.equal(change("soap", { active: false }), false);
  assert.equal(comboOf(combo, listings.filter((l) => l.id !== "soap")).ok, false);
});

test("an order with a combo: accepted, and the stock goes down for each counted product inside", async () => {
  assert.equal(await placeOrder("buyer1", "c1", orderWith([line, { id: "s1~rice", name: "Ponni Rice", price: "60", qty: 1, shopId: "s1" }], { total: 370 })), 200);
  const items = JSON.parse((await peek("orders/c1")).items);
  const sold = linesOf(items);
  assert.deepEqual(sold.map((i) => [i.listingId, i.qty]), [["rice", 4], ["soap", 2], ["rice", 1]]);
  await as("s1", async () => acceptShopOrder("s1", (await fetchShopOrders("s1")).find((o) => o.id === "c1")));
  assert.equal((await peek("shops/s1/products/rice")).stockQty, 5);
});

test("the bill: each product inside with its own GST rate, and the total is the combo price", () => {
  const o = { ...orderWith([line]), id: "abcdef", items: [line] };
  const bill = orderBill(o, shopHeader({ shopName: "S", gstin: "33AAAAA0000A1Z5" }));
  assert.equal(Math.round(bill.subtotal * 100), 28000);
  assert.deepEqual([bill.discount, bill.total], [0, 310]);
  const rice = line.comboItems.find((c) => c.id === "rice").amount * 2;
  const [g, ...rest] = gstSummary(bill);
  assert.equal(rest.length, 0);
  assert.equal(g.rate, 5);
  assert.ok(Math.abs(g.taxable + g.cgst + g.sgst - rice) < 0.01);
  assert.match(billHtml(bill, "a4"), /Ponni Rice - Combo: Pongal pack/);
  // Kadai Veedhi's own combos print as before
  const own = { id: "combo_x", name: "Combo: Home", price: "Rs.90", qty: 1, comboItems: [{ productId: "tn1", name: "Atta", qty: 1 }] };
  assert.deepEqual(orderBill({ items: [own], total: 90 }, {}).items.map((i) => [i.name, i.price]), [["Combo: Home", 90]]);
});

test("price check, on the shop's page and on the server: right, too cheap, other products inside, disguised", () => {
  const both = (it, total) => {
    const o = { total, deliveryFee: 30 };
    const docs = { [`shops/s1/combos/${combo.id}`]: { price: 140, items: RAW.items }, "shops/s1/products/rice": { price: "60" } };
    const page = checkShopOrder({ ...o, items: [it] }, listings, [combo]);
    const server = checkOrder({ ...o, items: JSON.stringify([it]) }, docs);
    assert.equal(page.ok, server.ok, JSON.stringify([page, server]));
    return server.notes.join();
  };
  assert.equal(both(line, 310), "");
  assert.match(both({ ...line, price: "100" }, 230), /combo price ₹140/);
  assert.match(both({ ...line, comboItems: [{ id: "rice", name: "Rice", qty: 9, amount: 140 }] }, 310), /not the same/);
  assert.match(both({ id: "s1~rice", shopId: "s1", name: "Ponni Rice", price: "1", qty: 1, comboItems: [] }, 31), /₹1 in order/);
  assert.equal(sourceOf(line).docPath, `shops/s1/combos/${combo.id}`);
});

test("order again: today's combo price; left out when it is off", async () => {
  await as("s1", () => saveShopCombo("s1", { ...combo, price: 145 }));
  const a = await freshCartItems([line], []);
  assert.deepEqual([a.missing, a.items[0].price, a.items[0].qty], [[], "145", 2]);
  await as("s1", () => saveShopCombo("s1", { ...combo, active: false }));
  assert.deepEqual((await freshCartItems([line], [])).missing, ["Combo: Pongal pack"]);
});
