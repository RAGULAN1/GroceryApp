// Step K1 on the real screens: the shop makes a coupon, the buyer uses it, the shop sees it on the order (COMMON_APP_PLAN.md).
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { closeAll, open } from "../setup/browser.mjs";
import { peek, peekAll, seed } from "../setup/emulator.mjs";
import { FULL, makeShop, makeTeam } from "../setup/shops.mjs";
import { KV, buyer, item } from "../setup/upi-shops.mjs";

const C = { type: "amount", value: 20, maxDiscount: 0, minOrder: 0, firstOrderOnly: false, validTill: "", active: true, show: true, note: "" };
before(async () => {
  await seed("settings/store", { shopName: "Kadai Veedhi", gstin: "", upiId: KV, cashOnDelivery: true, upiOnDelivery: true, allowPickup: true, deliveryFee: 30, minOrder: 0 });
  await Promise.all([makeShop("cs"), makeShop("other")]);
  await makeTeam("helper", "cs", FULL);
  await seed("coupons/KVALL", C);
});
after(closeAll);

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const place = async (p) => {
  await p.run(`[...document.querySelectorAll("div")].filter((e) => /^\\d+ [AP]M - \\d+ [AP]M$/.test(e.innerText?.trim())).pop().click()`);
  await pause(200);
  await p.run(`[...document.querySelectorAll("div")].filter((e) => /^Place order/.test(e.innerText?.trim())).pop().click()`);
};
const apply = async (p, code) => {
  await p.until(/Place order/);
  await pause(1200);
  await p.type("#coupon-input", code);
  await p.tap("coupon-apply");
};

test("the shop admin makes a coupon and shares it; the team has no Coupons page", async () => {
  const p = await open("/shop", { user: "cs" });
  await p.until("!!document.getElementById('shop-dashboard')");
  await p.tap("menu-coupons");
  await p.until("!!document.getElementById('coupons-none')");
  await p.type("#coupon-code", "pongal10");
  await p.tap("coupon-type-percent");
  await p.type("#coupon-value", "10");
  await p.type("#coupon-max", "15");
  await p.type("#coupon-min", "50");
  await p.tap("coupon-save");
  await p.until("!!document.getElementById('coupon-PONGAL10')");
  const c = await peek("shops/cs/coupons/PONGAL10");
  assert.deepEqual([c.type, c.value, c.maxDiscount, c.minOrder, c.active, c.show], ["percent", 10, 15, 50, true, true]);
  await p.tap("coupon-share-PONGAL10");
  const text = decodeURIComponent((await p.opened()).at(-1));
  assert.match(text, /PONGAL10/);
  assert.match(text, /10% தள்ளுபடி/);
  assert.match(text, /10% off/);
  assert.match(text, /\/shop\?id=cs/);
  assert.deepEqual(p.errors, []);

  const h = await open("/shop", { user: "helper" });
  await h.until("!!document.getElementById('shop-dashboard')");
  assert.equal(await h.has("menu-coupons"), false);
});

test("the buyer sees the coupon on the shop's page, uses it, and the shop sees it on the order", async () => {
  await seed("shops/cs/coupons/HIDDEN1", { ...C, show: false });
  const s = await open("/shop?id=cs", { user: "b1" });
  await s.until("!!document.getElementById('offer-PONGAL10')");
  assert.equal(await s.has("offer-HIDDEN1"), false);

  const p = await buyer("b1", [item("cs")]);
  await apply(p, "KVALL");
  await p.until(/This coupon code is not valid/);
  await p.type("#coupon-input", "PONGAL10");
  await p.tap("coupon-apply");
  await p.until(/🎟️ PONGAL10/);
  await place(p);
  await p.until(`location.pathname === "/order-confirmed" || window.kvAlerts.length`);
  assert.deepEqual(await p.alerts(), []);
  const o = (await peekAll("orders")).find((x) => x.userId === "b1");
  const goods = JSON.parse(o.items).reduce((n, i) => n + Number(String(i.price).replace(/[^\d.]/g, "")) * i.qty, 0);
  const off = Math.min(15, Math.round(goods / 10));
  assert.deepEqual([o.couponCode, o.couponDiscount, o.total], ["PONGAL10", off, goods + o.deliveryFee - off]);

  const d = await open("/shop", { user: "cs" });
  await d.until("!!document.getElementById('shop-dashboard')");
  await d.tap("menu-orders");
  await d.until(`!!document.getElementById("coupon-${o.id}")`);
});

test("the coupon is turned off while the buyer is at checkout: no order, the reason is shown, then it works without it", async () => {
  await seed("shops/cs/coupons/STOP20", C);
  const p = await buyer("b2", [item("cs")]);
  await apply(p, "STOP20");
  await p.until(/🎟️ STOP20/);
  await seed("shops/cs/coupons/STOP20", { ...C, active: false });
  await place(p);
  await p.until("window.kvAlerts.length");
  assert.match(JSON.stringify(await p.alerts()), /not active now/);
  assert.equal((await peekAll("orders")).some((x) => x.userId === "b2"), false);
  await p.run("window.kvAlerts.length = 0");
  await place(p);
  await p.until(`location.pathname === "/order-confirmed" || window.kvAlerts.length`);
  const o = (await peekAll("orders")).find((x) => x.userId === "b2");
  assert.equal(o.couponCode, undefined);
});

test("Kadai Veedhi's own coupon still works on its own orders", async () => {
  const p = await buyer("b3", [item("")]);
  await apply(p, "KVALL");
  await p.until(/🎟️ KVALL/);
  await place(p);
  await p.until(`location.pathname === "/order-confirmed" || window.kvAlerts.length`);
  const o = (await peekAll("orders")).find((x) => x.userId === "b3");
  assert.deepEqual([o.couponCode, o.couponDiscount], ["KVALL", 20]);
});
