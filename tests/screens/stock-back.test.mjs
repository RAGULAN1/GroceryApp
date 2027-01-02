// Step S1 on the real screens: cancel puts the stock back (COMMON_APP_PLAN.md).
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { closeAll, open } from "../setup/browser.mjs";
import { OWNER, peek, peekAll, seed } from "../setup/emulator.mjs";
import { makeShop, orderOf } from "../setup/shops.mjs";

before(async () => {
  await seed("settings/store", { shopName: "Kadai Veedhi", cashOnDelivery: true, deliveryFee: 30, minOrder: 0 });
  await makeShop("sbs");
});
after(closeAll);
const wait = async (fn, want) => {
  for (let i = 0; i < 50 && (await fn()) !== want; i++) await new Promise((r) => setTimeout(r, 200));
  assert.equal(await fn(), want);
};
const stock = async () => (await peek("shops/sbs/products/rice")).stockQty;
const shop = async (menu, group) => {
  const p = await open("/shop", { user: "sbs" });
  await p.until("!!document.getElementById('shop-dashboard')");
  if (!(await p.has(`menu-${menu}`))) await p.tap(`menu-group-${group}`);
  await p.tap(`menu-${menu}`);
  return p;
};
const admin = async () => {
  const p = await open("/admin", { admin: OWNER });
  await p.until("!!document.getElementById('app-sidebar')");
  if (!(await p.has("menu-orders"))) await p.tap("menu-group-g-orders");
  await p.tap("menu-orders");
  return p;
};
const box = async (p, name) => {
  await p.until(new RegExp(name));
  await p.run(`[...document.querySelectorAll("div")].filter((e) => /${name}/.test(e.innerText) && e.tabIndex === 0).pop().click()`);
};

test("the shop accepts and cancels an order", async () => {
  await seed("orders/sbo001", orderOf("b1", "sbs"));
  const p = await shop("orders");
  await p.until("!!document.getElementById('order-sbo001')");
  await p.run(`[...document.querySelectorAll("#order-sbo001 div")].filter((e) => /Accept/.test(e.innerText) && e.tabIndex === 0).pop().click()`);
  await wait(stock, 8);
  await p.tap("orders-show-Processing");
  await p.tap("cancel-sbo001");
  await wait(stock, 10);
  await p.tap("orders-show-Cancelled");
  await p.until("!!document.getElementById('stock-is-back-sbo001')");
  assert.equal(await p.has("stock-back-sbo001"), false);
  assert.deepEqual(p.errors, []);
});

test("the shop makes a counter bill and cancels it: the stock on the tile and in the list comes back", async () => {
  const p = await shop("billing", "g-billing");
  await p.type("#bill-search", "Ponni");
  await p.tap("tile-rice");
  await p.tap("bill-save");
  await wait(stock, 9);
  const [b] = await peekAll("shops/sbs/bills");
  await p.until(`!!document.getElementById("hist-${b.id}")`);
  await p.run(`[...document.querySelectorAll("#hist-${b.id} div")].filter((e) => e.innerText?.trim() === "✕").pop().click()`);
  await wait(stock, 10);
  assert.deepEqual(p.errors, []);
});

test("Admin cancels a shop's accepted order, and accepts and cancels Kadai Veedhi's own order", async () => {
  await seed("orders/sbo002", orderOf("b1", "sbs", { status: "Processing", stockTaken: JSON.stringify([{ path: "shops/sbs/products/rice", qty: 2, name: "Ponni Rice" }]) }));
  await seed("shops/sbs/products/rice", { ...(await peek("shops/sbs/products/rice")), stockQty: 8 });
  const p = await admin();
  await box(p, "Processing");
  await p.tap("admin-Cancelled-sbo002");
  await wait(stock, 10);
  assert.match(JSON.stringify(await p.alerts()), /stock was put back/);

  await seed("adminProducts/atta", { name: "Test Atta", nameTa: "", price: "50", unit: "1 kg", category: "Grains", stock: 20 });
  const { shopId, shopName, deliveryBy, ...own } = orderOf("b1", "x", { items: JSON.stringify([{ id: "a_atta", name: "Test Atta", price: "50", qty: 3 }]) });
  await seed("orders/sbo003", own);
  const kv = async () => (await peek("adminProducts/atta")).stock;
  const q = await admin();
  await box(q, "New Orders");
  await q.tap("admin-Processing-sbo003");
  await wait(kv, 17);
  const r = await admin();
  await box(r, "Processing");
  await r.tap("admin-Cancelled-sbo003");
  await wait(kv, 20);
  assert.equal((await peek("orders/sbo003")).stockBack, true);
});
