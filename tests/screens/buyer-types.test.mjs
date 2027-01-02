// Step B4 on the real screens: type buttons only where a place has more than one type; a hotel never in All shops.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { closeAll } from "../setup/browser.mjs";
import { peek, peekAll, seed } from "../setup/emulator.mjs";
import { makeShop } from "../setup/shops.mjs";
import { PLACE, buyer, item, makeAll } from "../setup/upi-shops.mjs";

const AREA = PLACE.area;
before(async () => {
  await makeAll();
  await seed("masters/st-hotel", { kind: "shoptype", name: "Hotel", nameTa: "ஹோட்டல்", emoji: "🍽️", parent: "hotel", order: 20, active: true });
});
after(closeAll);

const at = async (path, lang) => {
  const p = await buyer("looker", [], path, { lang });
  await p.until("!!document.getElementById('shop-good')");
  return p;
};

test("only grocery shops live: the shops page is as before", async () => {
  const p = await at("/shops");
  await new Promise((r) => setTimeout(r, 1000));
  assert.ok(!(await p.has("shop-types")));
  const text = await p.text();
  assert.match(text, /All shops in Namakkal/);
  assert.doesNotMatch(text, /Grocery\b(?! shops| delivery)/);
  assert.match(await p.run("document.getElementById('shop-good').innerText"), /^🏪\s+Shop good\s+📍 Pallipalayam, Namakkal\n/);
  assert.deepEqual(p.errors, []);
});

test("a hotel is live too: buttons, each type's shops, and the choice is kept", async () => {
  await makeShop("mess", { shopName: "Anna Mess", shopType: "st-hotel", area: AREA });
  await seed("shops/mess/products/dosa", { productId: "", name: "Masala Dosa", unit: "1 plate", price: "50", category: "Tiffin", inStock: true, active: true });
  const p = await at("/shops");
  await p.until("!!document.getElementById('shop-types')");
  assert.ok((await p.has("shop-mess")) && (await p.has("shop-kv")));
  assert.match(await p.run("document.getElementById('shop-mess').innerText"), /🍽️[\s\S]*Hotel/);
  assert.match(await p.text(), /All grocery shops in Namakkal/);
  await p.tap("pick-st-hotel");
  assert.deepEqual([await p.has("shop-mess"), await p.has("shop-good"), await p.has("shop-kv")], [true, false, false]);
  await p.tap("shop-mess");
  await p.until("!!document.getElementById('shop-type')");
  await p.until(/Masala Dosa/);
  await p.run("history.back()");
  await p.until("!!document.getElementById('pick-st-hotel')");
  assert.deepEqual([await p.has("shop-mess"), await p.has("shop-good")], [true, false], "the choice is kept");
  await p.tap("pick-st-grocery");
  assert.deepEqual([await p.has("shop-mess"), await p.has("shop-good"), await p.has("shop-kv")], [false, true, true]);
  await p.tap("pick-all");
  assert.ok((await p.has("shop-mess")) && (await p.has("shop-good")));
  assert.deepEqual(p.errors, []);

  const ta = await at("/", "ta");
  await ta.until("!!document.getElementById('pick-st-hotel')");
  assert.match(await ta.run("document.getElementById('shop-types').innerText"), /அனைத்தும்[\s\S]*மளிகை[\s\S]*ஹோட்டல்/);
  assert.deepEqual(ta.errors, []);
});

test("the hotel's food is not among All shops products, nor found by search there", async () => {
  const p = await buyer("looker", [], "/products");
  await p.until(/Ponni Rice/);
  assert.doesNotMatch(await p.text(), /Masala Dosa|Tiffin/);
  const s = await buyer("looker", [], "/search?q=dosa");
  await s.until(/No products found/);
  assert.deepEqual([...p.errors, ...s.errors], []);
});

const order = async (p) => {
  await p.until(/Place order/);
  await p.until("!/Loading/.test(document.body.innerText)");
  await new Promise((r) => setTimeout(r, 1200));
  await p.run(`[...document.querySelectorAll("div")].filter((e) => /^\\d+ [AP]M - \\d+ [AP]M$/.test(e.innerText?.trim())).pop().click()`);
  await new Promise((r) => setTimeout(r, 200));
  await p.run(`[...document.querySelectorAll("div")].filter((e) => /^Place order/.test(e.innerText?.trim())).pop().click()`);
  await p.until(`location.pathname === "/order-confirmed" || window.kvAlerts.length`);
};
const kv = (id) => ({ ...item(id, "products"), id: `kv~${id}~rice` });

test("an old All shops cart with a shop that is a hotel now: a clear message, and no part of it is ordered", async () => {
  const p = await buyer("mixed", [kv("good"), kv("mess")]);
  await order(p);
  assert.match((await p.alerts()).join(), /is not in "Kadai Veedhi - All shops" now/);
  assert.equal((await peekAll("orders")).length, 0);
  assert.deepEqual(p.errors, []);
});

test("an All shops cart from grocery shops, and a hotel's own page, still order", async () => {
  const p = await buyer("two", [kv("good"), kv("none")]);
  await order(p);
  assert.deepEqual(await p.alerts(), []);
  const q = await buyer("eater", [item("mess")]);
  await order(q);
  assert.deepEqual(await q.alerts(), []);
  const all = await peekAll("orders");
  assert.deepEqual(all.filter((o) => o.userId === "two").map((o) => [o.shopId, o.mode]).sort(), [["good", "products"], ["none", "products"]]);
  assert.equal(all.find((o) => o.userId === "eater").shopId, "mess");
  assert.equal((await peek("shops/mess")).shopType, "st-hotel");
});
