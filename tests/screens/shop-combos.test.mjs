// Step K2 on the real screens: the shop makes a combo, a buyer orders it, the shop accepts it (COMMON_APP_PLAN.md).
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { closeAll, open } from "../setup/browser.mjs";
import { peek, peekAll, seed } from "../setup/emulator.mjs";
import { FULL, makeShop, makeTeam } from "../setup/shops.mjs";
import { KV, buyer } from "../setup/upi-shops.mjs";

before(async () => {
  await seed("settings/store", { shopName: "Kadai Veedhi", gstin: "", upiId: KV, cashOnDelivery: true, upiOnDelivery: true, allowPickup: true, deliveryFee: 30, minOrder: 0 });
  await makeShop("cb", { gstin: "33AAAAA0000A1Z5" });
  await makeTeam("helper2", "cb", FULL);
});
after(closeAll);
const shop = async (menu, user = "cb") => {
  const p = await open("/shop", { user });
  await p.until("!!document.getElementById('shop-dashboard')");
  if (menu) await p.tap(`menu-${menu}`);
  return p;
};

test("the shop makes a combo and shares it; the team has no Combos page", async () => {
  const p = await shop("combos");
  await p.until("!!document.getElementById('combos-none')");
  await p.type("#combo-name", "Pongal pack");
  await p.type("#combo-search", "Ponni");
  await p.tap("combo-add-rice");
  await p.type("#combo-search", "Soap");
  await p.tap("combo-add-soap");
  await p.type("#combo-price", "85");
  await p.until(/One by one: ₹95/);
  await p.until(/Buyer saves ₹10/);
  await p.until("!!document.getElementById('combo-gst-note')");
  await p.tap("combo-save");
  await p.until(/1 × Ponni Rice, 1 × Soap/);
  const [c] = await peekAll("shops/cb/combos");
  assert.deepEqual([c.name, c.price, c.active], ["Pongal pack", 85, true]);
  await p.tapText("💬 Share");
  assert.match(decodeURIComponent((await p.opened()).at(-1)), /Pongal pack\* - ₹85[\s\S]*\/shop\?id=cb/);
  assert.deepEqual(p.errors, []);
  assert.equal(await (await shop("", "helper2")).has("menu-combos"), false);
});

test("a buyer orders the combo; the shop sees what is inside and accepts; the stock goes down", async () => {
  const p = await buyer("cb1", [], "/shop?id=cb");
  await p.until("!!document.getElementById('shop-combos')");
  await p.until(/You save ₹10/);
  await p.tapText("Add combo to cart");
  await p.until(`JSON.parse(localStorage.kadai_cart || "{}").items?.length === 1`);
  await p.go("/checkout");
  await p.until(/Place order/);
  await new Promise((r) => setTimeout(r, 1200));
  await p.run(`[...document.querySelectorAll("div")].filter((e) => /^\\d+ [AP]M - \\d+ [AP]M$/.test(e.innerText?.trim())).pop().click()`);
  await new Promise((r) => setTimeout(r, 200));
  await p.run(`[...document.querySelectorAll("div")].filter((e) => /^Place order/.test(e.innerText?.trim())).pop().click()`);
  await p.until(`location.pathname === "/order-confirmed" || window.kvAlerts.length`);
  assert.deepEqual(await p.alerts(), []);
  const o = (await peekAll("orders")).find((x) => x.userId === "cb1");
  const [it] = JSON.parse(o.items);
  assert.deepEqual([it.comboItems.map((c) => c.id), Math.round(it.comboItems.reduce((s, c) => s + c.amount, 0) * 100), o.total], [["rice", "soap"], 8500, 85 + o.deliveryFee]);

  const d = await shop("orders");
  await d.until(/• 1 × Ponni Rice/);
  await d.until(`!!document.getElementById("shop-price-ok-${o.id}")`);
  await d.run(`[...document.querySelectorAll("#order-${o.id} div")].filter((e) => /Accept/.test(e.innerText) && e.tabIndex === 0).pop().click()`);
  for (let i = 0; i < 50 && (await peek("shops/cb/products/rice")).stockQty !== 9; i++) await new Promise((r) => setTimeout(r, 200));
  assert.equal((await peek("shops/cb/products/rice")).stockQty, 9);
});

test("a product inside is out of stock: buyers do not see the combo, the shop sees why", async () => {
  await seed("shops/cb/products/rice", { ...(await peek("shops/cb/products/rice")), stockQty: 0 });
  const p = await buyer("cb2", [], "/shop?id=cb");
  await p.until(/Soap/);
  await new Promise((r) => setTimeout(r, 1000));
  assert.equal(await p.has("shop-combos"), false);
  await (await shop("combos")).until(/Buyers cannot buy this combo now/);
});
