// Step C2: full payment at the shop for Tick & Pick, and My orders after "Advance received" (COMMON_APP_PLAN.md).
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { closeAll, open } from "../setup/browser.mjs";
import { peek, peekAll, seed } from "../setup/emulator.mjs";
import { BILLING_PACK, FULL, makeShop, makeTeam, orderOf } from "../setup/shops.mjs";
import { KV, NOT_ONLINE, buyer, item, makeAll } from "../setup/upi-shops.mjs";

const AT_SHOP = "Pay the full amount at the shop";
before(async () => {
  await makeAll();
  await makeShop("on", { upiId: "onshop@okaxis", pickupCash: true });
  await makeShop("onnone", { upiId: "", pickupCash: true });
  await makeShop("packon", { upiId: "", pickupCash: true, perms: BILLING_PACK, role: "Billing Pack" });
  await makeShop("setme", { upiId: "setme@okaxis" });
  await makeShop("close", { upiId: "close@okaxis", pickupCash: true });
  await makeTeam("manager", "setme", FULL);
});
after(closeAll);

const atCheckout = async (uid, items, more) => {
  const p = await buyer(uid, items, "/checkout", more);
  await p.until(/Place order|ஆர்டர் செய்/);
  await p.until("!/Loading/.test(document.body.innerText)");
  await new Promise((r) => setTimeout(r, 1200));
  return p;
};
const choices = async (p) => {
  const t = await p.text();
  return [/Pay full now by UPI/.test(t) && "full", /Pay half now/.test(t) && "half", t.includes(AT_SHOP) && "shop"].filter(Boolean);
};
async function place(p, uid) {
  await p.run(`[...document.querySelectorAll("div")].filter((e) => /^\\d+ [AP]M - \\d+ [AP]M$/.test(e.innerText?.trim())).pop().click()`);
  await new Promise((r) => setTimeout(r, 200));
  await p.run(`[...document.querySelectorAll("div")].filter((e) => /^Place order/.test(e.innerText?.trim())).pop().click()`);
  await p.until(`location.pathname === "/order-confirmed" || window.kvAlerts.length`);
  assert.deepEqual(await p.alerts(), []);
  return (await peekAll("orders")).filter((o) => o.userId === uid);
}
const noMoneyOnline = (o) => {
  assert.equal(o.paymentMethod, "Cash at the shop");
  assert.equal(o.fulfilment, "pickup");
  for (const k of ["payUpi", "payName", "paymentStatus", "advanceAmount", "balanceDue"]) assert.ok(!(k in o), k);
};

// ---------- the buyer ----------
test("off: full or half by UPI only", async () => {
  const p = await atCheckout("c-off", [item("good")]);
  await p.tap("fulfil-pickup");
  assert.deepEqual(await choices(p), ["full", "half"]);
});

test("on: a third choice, the order has no UPI ID and no advance; not offered for a delivery", async () => {
  const p = await atCheckout("c-on", [item("on")]);
  assert.deepEqual(await choices(p), []);
  await p.tap("fulfil-pickup");
  assert.deepEqual(await choices(p), ["full", "half", "shop"]);
  assert.match(await p.text(), /Tick & Pick needs online payment/);
  await p.tapText(AT_SHOP);
  await p.until("!/Tick & Pick needs online payment/.test(document.body.innerText)");
  const [o] = await place(p, "c-on");
  noMoneyOnline(o);
  await p.until(/Order placed/);
  const page = await p.text();
  assert.ok(page.includes(AT_SHOP));
  assert.ok(!/by UPI/.test(page) && !page.includes("@"));
});

test("on, shop with no UPI ID: Tick & Pick with payment at the shop only", async () => {
  const p = await atCheckout("c-onnone", [item("onnone")]);
  await p.tap("fulfil-pickup");
  assert.deepEqual(await choices(p), ["shop"]);
  noMoneyOnline((await place(p, "c-onnone"))[0]);
});

test("on, Billing Pack shop with no UPI ID: it takes online orders", async () => {
  const list = await buyer("c-pack", [], "/shops");
  await list.until(/Shop packon/);
  const card = await list.run(`document.getElementById("shop-packon").innerText`);
  assert.match(card, /Tick & Pick only/);
  assert.ok(!card.includes(NOT_ONLINE));
  const p = await atCheckout("c-pack", [item("packon")]);
  assert.ok(!(await p.text()).includes(NOT_ONLINE));
  noMoneyOnline((await place(p, "c-pack"))[0]);
});

test("on, All shops cart with one shop's items: Tick & Pick can be paid at the shop", async () => {
  const p = await atCheckout("c-all", [item("onnone", "products")]);
  await p.tap("fulfil-pickup");
  assert.deepEqual(await choices(p), ["shop"]);
  const [o] = await place(p, "c-all");
  noMoneyOnline(o);
  assert.deepEqual([o.mode, o.shopId], ["products", "onnone"]);
});

// ---------- My orders ----------
test("My orders: after Advance received it shows the rest to pay at the shop and no UPI box", async () => {
  const half = { fulfilment: "pickup", deliveryFee: 0, total: 201, paymentMethod: "UPI advance (half now)", advanceAmount: 101, balanceDue: 100, payUpi: "goodshop@okaxis", payName: "Shop good" };
  const put = (id, more) => seed(`orders/${id}`, orderOf("c-my", "good", { ...half, ...more }));
  await put("adv001", { paymentStatus: "advance", status: "Processing", createdAt: "2026-12-30T05:00:00.000Z" });
  await put("new001", { paymentStatus: "unpaid", createdAt: "2026-12-29T05:00:00.000Z" });
  await put("done01", { paymentStatus: "advance", status: "Delivered", createdAt: "2026-12-28T05:00:00.000Z" });
  await put("paid01", { paymentStatus: "paid", createdAt: "2026-12-27T05:00:00.000Z" });
  await seed("orders/shop01", orderOf("c-my", "good", { fulfilment: "pickup", deliveryFee: 0, total: 150, paymentMethod: "Cash at the shop", createdAt: "2026-12-26T05:00:00.000Z" }));
  const show = async (no, lang) => {
    const p = await open("/login", { user: "c-my", ...(lang ? { lang } : {}) });
    await p.until(`document.body.innerText.includes("${no}")`);
    await p.run(`[...document.querySelectorAll("div")].filter((e) => e.innerText?.includes("${no}") && e.children.length < 3).pop().click()`);
    await p.until(`[...document.querySelectorAll("[id^=reorder-]")].length`);
    return { text: await p.text(), box: await p.has("upi-box"), left: (await p.has("my-balance")) ? await p.run(`document.getElementById("my-balance").innerText`) : "" };
  };
  const adv = await show("ADV001");
  assert.equal(adv.box, false);
  assert.match(adv.left, /Advance received/);
  assert.match(adv.left, /₹100 to pay at the shop/);
  const fresh = await show("NEW001");
  assert.equal(fresh.left, "");
  assert.match(fresh.text, /Pay ₹101 by UPI/);
  const done = await show("DONE01");
  assert.deepEqual([done.box, done.left], [false, ""], "collected: nothing more to pay");
  assert.match((await show("PAID01")).text, /Paid by UPI - thank you/);
  const cash = await show("SHOP01");
  assert.equal(cash.box, false);
  assert.ok(cash.text.includes(AT_SHOP));
  const ta = await show("ADV001", "ta");
  assert.match(ta.left, /₹100/);
  assert.ok(!/Advance|to pay/.test(ta.left), ta.left);
});

// ---------- the shop ----------
const shopScreen = async (id, menu, more = {}) => {
  const p = await open("/shop", { user: id, ...more });
  await p.until("!!document.getElementById('shop-dashboard')");
  if (menu) {
    for (const g of ["g-billing", "g-settings", "g-stock", "g-reports", "g-money", "g-sales"]) if (!(await p.has(`menu-${menu}`)) && (await p.has(`menu-group-${g}`))) await p.tap(`menu-group-${g}`);
    await p.tap(`menu-${menu}`);
  }
  return p;
};
const saved = async (p) => {
  await p.tap("shop-save");
  await p.until("window.kvAlerts.length");
  assert.match((await p.alerts()).join(" "), /Your shop settings are saved/);
};

test("Shop settings: off at first, the shop admin turns it on and off", async () => {
  const p = await shopScreen("setme", "shop");
  await p.until("!!document.getElementById('pickup-cash')");
  await saved(p);
  assert.ok(!("pickupCash" in (await peek("shops/setme"))), "saving other settings does not touch it");
  const on = await shopScreen("setme", "shop");
  await on.tap("pickup-cash-on");
  await saved(on);
  assert.equal((await peek("shops/setme")).pickupCash, true);
  const off = await shopScreen("setme", "shop");
  await off.tap("pickup-cash-off");
  await saved(off);
  assert.equal((await peek("shops/setme")).pickupCash, false);
});

test("Shop settings: a team member does not see it and can still save the rest", async () => {
  const p = await shopScreen("manager", "shop");
  await p.until("!!document.getElementById('shop-save')");
  assert.equal(await p.has("pickup-cash"), false);
  await p.type("#det-shopName", "Shop setme 2");
  await saved(p);
  assert.equal((await peek("shops/setme")).shopName, "Shop setme 2");
});

test("the UPI message fits a shop that takes payment at the shop", async () => {
  const p = await shopScreen("packon");
  const note = await p.run(`document.getElementById("upi-notice").innerText`);
  assert.match(note, /Add your UPI ID to accept UPI/);
  assert.ok(!/Tick & Pick|no online orders/.test(note), note);
});

test("poster: Tick & Pick also for a shop with payment at the shop and no UPI ID, without a UPI QR", async () => {
  for (const id of ["onnone", "packon"]) {
    const p = await shopScreen(id, "poster");
    await p.until("!!document.getElementById('poster-qr')");
    await new Promise((r) => setTimeout(r, 400));
    await p.tap("poster-print");
    const html = (await p.opened()).join("");
    assert.match(html, /Tick &amp; Pick/, id);
    assert.ok(!/Pay by UPI/.test(html), id);
    await p.tap("poster-wa");
    assert.match(decodeURIComponent((await p.opened()).pop()), /Tick & Pick/, id);
  }
});

test("Orders and Day closing: the shop sees what to collect, and it is counted as cash unless paid by UPI at the counter", async () => {
  const at = { fulfilment: "pickup", deliveryFee: 0, paymentMethod: "Cash at the shop" };
  await seed("orders/clo001", orderOf("x1", "close", { ...at, total: 150, status: "Out for Delivery" }));
  await seed("orders/clo002", orderOf("x2", "close", { ...at, total: 70, status: "Out for Delivery" }));
  const p = await shopScreen("close", "orders");
  await p.until(/All \(2\)/);
  await p.tapText("All (2)");
  await p.until("!!document.getElementById('order-clo001')");
  const card = await p.run(`document.getElementById("order-clo001").innerText`);
  assert.match(card, /Collect ₹150 at the shop/);
  assert.match(card, /Paid by UPI/);
  assert.ok(!/Mark as paid/.test(card));
  const collected = (id) => p.run(`[...document.querySelectorAll("#order-${id} div")].filter((e) => /Collected by customer/.test(e.innerText)).pop().click()`);
  await p.tap("paid-clo002");
  await p.until(`/✅ Paid/.test(document.getElementById("order-clo002").innerText)`);
  await collected("clo001");
  await collected("clo002");
  for (const id of ["clo001", "clo002"]) for (let i = 0; i < 30 && (await peek(`orders/${id}`)).status !== "Delivered"; i++) await new Promise((r) => setTimeout(r, 200));
  const d = await shopScreen("close", "dayclose");
  await d.until("!!document.getElementById('close-should')");
  await d.until(`/₹150/.test(document.getElementById("close-should").innerText)`);
  assert.match(await d.run(`document.getElementById("close-sum").innerText`), /₹220/);
});

test("Tamil: checkout, Shop settings and Orders", async () => {
  const c = await atCheckout("c-ta", [item("on")], { lang: "ta" });
  await c.tap("fulfil-pickup");
  const t = await c.text();
  assert.ok(!t.includes(AT_SHOP) && t.includes("முழுத் தொகையையும் கடையில் செலுத்து"));
  assert.ok(!t.includes(KV));
  const s = await shopScreen("on", "shop", { lang: "ta" });
  const box = await s.run(`document.getElementById("pickup-cash").innerText`);
  assert.match(box, /[஀-௿]/);
  assert.ok(!/[a-z]{4,}/i.test(box), box);
  await seed("orders/tam001", orderOf("x3", "on", { fulfilment: "pickup", deliveryFee: 0, total: 150, paymentMethod: "Cash at the shop" }));
  const o = await shopScreen("on", "orders", { lang: "ta" });
  await o.until("!!document.getElementById('order-tam001')");
  const line = await o.run(`document.getElementById("collect-tam001").innerText`);
  assert.match(line, /₹150/);
  assert.ok(!/Collect|Cash/.test(line), line);
});
