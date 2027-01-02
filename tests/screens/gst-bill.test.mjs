// Step A1 on the real screens: a bill and an order keep the GST details they were made with (COMMON_APP_PLAN.md).
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { closeAll, open } from "../setup/browser.mjs";
import { OWNER, peek, peekAll, seed } from "../setup/emulator.mjs";
import { makeShop } from "../setup/shops.mjs";
import { KV, buyer, item } from "../setup/upi-shops.mjs";

const A = "33AAAAA0000A1Z5";
const B = "33BBBBB1111B1Z6";
before(async () => {
  await seed("settings/store", { shopName: "Kadai Veedhi", gstin: "", upiId: KV, cashOnDelivery: true, upiOnDelivery: true, allowPickup: true, deliveryFee: 30, minOrder: 0 });
  await Promise.all([makeShop("tax", { gstin: A }), makeShop("sell", { gstin: A })]);
});
after(closeAll);

const shop = async (menu, group) => {
  const p = await open("/shop", { user: "tax" });
  await p.until("!!document.getElementById('shop-dashboard')");
  if (!(await p.has(`menu-${menu}`))) await p.tap(`menu-group-${group}`);
  await p.tap(`menu-${menu}`);
  return p;
};
const whatsapp = async (p) => decodeURIComponent((await p.opened()).at(-1) || "");

test("the shop makes a bill, changes its GSTIN in Settings, and sends the same bill again", async () => {
  const p = await shop("billing", "g-billing");
  await p.type("#bill-search", "Ponni");
  await p.tap("tile-rice");
  await p.tap("bill-save");
  await p.until("!!document.getElementById('bill-done')");
  const [made] = await peekAll("shops/tax/bills");
  assert.deepEqual([made.gstMode, made.shopGstin], ["regular", A]);

  const s = await shop("shop", "g-settings");
  await s.tap("gst-change");
  await s.type("#gst-no", B);
  await s.tap("gst-save");
  await s.until("window.kvAlerts.length > 1");
  const saved = await peek("shops/tax");
  assert.deepEqual([saved.gstin, saved.legacyGstin], [B, A]);

  const again = await shop("billing", "g-billing");
  await again.until(`!!document.getElementById("hist-${made.id}")`);
  await again.tapText("💬");
  const text = await whatsapp(again);
  assert.ok(text.includes(A) && !text.includes(B), text);
  assert.deepEqual(again.errors, []);
});

test("an order keeps the shop's GSTIN, also when it changes while the buyer is at checkout; buyer and Admin see it on the bill", async () => {
  const p = await buyer("b-gst", [{ ...item("sell"), gstRate: "5", hsn: "1006" }]);
  await p.until(/Place order/);
  await new Promise((r) => setTimeout(r, 1200));
  await seed("shops/sell", { ...(await peek("shops/sell")), gstin: B, legacyGstin: A });
  await p.run(`[...document.querySelectorAll("div")].filter((e) => /^\\d+ [AP]M - \\d+ [AP]M$/.test(e.innerText?.trim())).pop().click()`);
  await new Promise((r) => setTimeout(r, 200));
  await p.run(`[...document.querySelectorAll("div")].filter((e) => /^Place order/.test(e.innerText?.trim())).pop().click()`);
  await p.until(`location.pathname === "/order-confirmed" || window.kvAlerts.length`);
  assert.deepEqual(await p.alerts(), []);
  const [o] = await peekAll("orders");
  assert.deepEqual([o.gstMode, o.shopGstin], ["regular", B]);

  const mine = await open("/login", { user: "b-gst" });
  await mine.tapText("Tap to see items ▾");
  await mine.tap(`my-wa-bill-${o.id}`);
  assert.match(await whatsapp(mine), new RegExp(`incl\\. GST .*${B}`));
  const admin = await open("/admin", { admin: OWNER });
  await admin.until("!!document.getElementById('app-sidebar')");
  if (!(await admin.has("menu-orders"))) await admin.tap("menu-group-g-orders");
  await admin.tap("menu-orders");
  await admin.until(/New Orders/);
  await admin.run(`[...document.querySelectorAll("div")].filter((e) => /New Orders/.test(e.innerText) && e.tabIndex === 0).pop().click()`);
  await admin.tap(`admin-wa-bill-${o.id}`);
  assert.ok((await whatsapp(admin)).includes(B));
});

test("Kadai Veedhi's own order is placed as before", async () => {
  const p = await buyer("b-own", [item("")]);
  await p.until(/Place order/);
  await new Promise((r) => setTimeout(r, 1200));
  await p.run(`[...document.querySelectorAll("div")].filter((e) => /^\\d+ [AP]M - \\d+ [AP]M$/.test(e.innerText?.trim())).pop().click()`);
  await new Promise((r) => setTimeout(r, 200));
  await p.run(`[...document.querySelectorAll("div")].filter((e) => /^Place order/.test(e.innerText?.trim())).pop().click()`);
  await p.until(`location.pathname === "/order-confirmed" || window.kvAlerts.length`);
  const o = (await peekAll("orders")).find((x) => x.userId === "b-own");
  assert.deepEqual([o.gstMode, o.shopGstin], ["off", ""]);
});
