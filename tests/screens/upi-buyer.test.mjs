// Step 0.3, the buyer: a partner shop's UPI payments go only to that shop's own UPI ID (COMMON_APP_PLAN.md).
// Real screens in the test browser, real orders in the emulator.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { after, before, test } from "node:test";
import { closeAll, open } from "../setup/browser.mjs";
import { peek, peekAll, seed } from "../setup/emulator.mjs";
import { orderOf } from "../setup/shops.mjs";
import { KV, NOT_ONLINE, buyer, item, makeAll } from "../setup/upi-shops.mjs";

before(makeAll);
after(closeAll);

const atCheckout = async (uid, items, more) => {
  const p = await buyer(uid, items, "/checkout", more);
  await p.until(/Place order|ஆர்டர் செய்/);
  await p.until("!/Loading/.test(document.body.innerText)");
  await new Promise((r) => setTimeout(r, 1200)); // the shop's details arrive
  return p;
};
const choices = async (p) => {
  const t = await p.text();
  return { now: /Pay (full )?now by UPI/.test(t), half: /Pay half now/.test(t), door: /UPI on delivery/.test(t), cash: /Cash on delivery/.test(t), pickup: await p.has("fulfil-pickup") };
};
async function place(p, uid) {
  await p.run(`[...document.querySelectorAll("div")].filter((e) => /^\\d+ [AP]M - \\d+ [AP]M$/.test(e.innerText?.trim())).pop().click()`);
  await new Promise((r) => setTimeout(r, 200));
  await p.run(`[...document.querySelectorAll("div")].filter((e) => /^Place order/.test(e.innerText?.trim())).pop().click()`);
  await p.until(`location.pathname === "/order-confirmed" || window.kvAlerts.length`);
  assert.deepEqual(await p.alerts(), []);
  return (await peekAll("orders")).filter((o) => o.userId === uid);
}

test("1. shop with its own UPI ID: UPI and Tick & Pick show, the money goes to the shop", async () => {
  const p = await atCheckout("b-good", [item("good")]);
  assert.deepEqual(await choices(p), { now: true, half: false, door: true, cash: true, pickup: true });
  await p.tap("fulfil-pickup");
  await p.tapText("Pay half now, rest at the shop");
  const [o] = await place(p, "b-good");
  assert.equal(o.payUpi, "goodshop@okaxis");
  assert.equal(o.payName, "Shop good");
  assert.equal(o.advanceAmount, 90);
  await p.until(/goodshop@okaxis/); // the order page asks for the half, to the shop's ID
  assert.match(await p.text(), /Pay ₹90 by UPI/);
});

for (const id of ["none", "bad"]) {
  test(`${id === "none" ? "2 and 4. shop with no UPI ID" : "3. shop with a wrong UPI ID"}: no UPI, no Tick & Pick, cash on delivery works`, async () => {
    const p = await atCheckout(`b-${id}`, [item(id)]);
    assert.deepEqual(await choices(p), { now: false, half: false, door: false, cash: true, pickup: false });
    const [o] = await place(p, `b-${id}`);
    assert.equal(o.paymentMethod, "Cash on Delivery");
    assert.equal(o.shopId, id);
    assert.ok(!JSON.stringify(o).includes("@"), "no UPI ID in the order");
    assert.ok(!(await p.text()).includes(KV), "Kadai Veedhi's UPI ID is not shown");
  });
}

test("4. cash on delivery works for a shop with no UPI ID, also if Kadai Veedhi's own cash setting is off", async () => {
  await seed("settings/store", { shopName: "Kadai Veedhi", upiId: KV, cashOnDelivery: false, upiOnDelivery: true, allowPickup: true, deliveryFee: 30, minOrder: 0 });
  const p = await atCheckout("b-none2", [item("none")]);
  const c = await choices(p);
  await seed("settings/store", { shopName: "Kadai Veedhi", upiId: KV, cashOnDelivery: true, upiOnDelivery: true, allowPickup: true, deliveryFee: 30, minOrder: 0 });
  assert.deepEqual(c, { now: false, half: false, door: false, cash: true, pickup: false });
});

test("5. Kadai Veedhi's own order keeps Kadai Veedhi's UPI ID", async () => {
  const p = await atCheckout("b-kv", [item("")]);
  await p.tapText("Pay now by UPI");
  const [o] = await place(p, "b-kv");
  assert.equal(o.payUpi, KV);
});

test("6. All shops order that Kadai Veedhi delivers keeps Kadai Veedhi's UPI ID, also with a shop that has none", async () => {
  const p = await atCheckout("b-all", [item("none", "products"), item("good", "products")]);
  await p.tapText("Pay now by UPI");
  const list = await place(p, "b-all");
  assert.equal(list.length, 2);
  for (const o of list) assert.deepEqual([o.mode, o.deliveryBy, o.payUpi], ["products", "kadai", KV]);
});

test("6a. All shops cart, one shop's items, Kadai Veedhi delivers: Kadai Veedhi's UPI ID", async () => {
  const p = await atCheckout("b-one-del", [item("good", "products")]);
  await p.tapText("Pay now by UPI");
  const [o] = await place(p, "b-one-del");
  assert.deepEqual([o.fulfilment, o.payUpi], ["delivery", KV]);
});

test("6b. All shops cart, one shop's items, Tick & Pick: that shop's own UPI ID", async () => {
  const p = await atCheckout("b-one-pick", [item("good", "products")]);
  await p.tap("fulfil-pickup");
  await p.tapText("Pay full now by UPI");
  const [o] = await place(p, "b-one-pick");
  assert.deepEqual([o.fulfilment, o.shopId, o.payUpi, o.payName], ["pickup", "good", "goodshop@okaxis", "Shop good"]);
  await p.until(/goodshop@okaxis/);
  assert.match(await p.text(), /Pay full now by UPI/); // the payment's name on the order page
  assert.ok(!(await p.text()).includes(KV));
});

test("6c. All shops cart, one shop that has no UPI ID: no Tick & Pick; delivery by Kadai Veedhi keeps its UPI", async () => {
  const p = await atCheckout("b-one-none", [item("none", "products")]);
  const c = await choices(p);
  assert.equal(c.pickup, false);
  assert.equal(c.half, false);
  await p.tapText("Pay now by UPI");
  const [o] = await place(p, "b-one-none");
  assert.deepEqual([o.fulfilment, o.payUpi], ["delivery", KV]);
});

// ---------- Billing Pack shop (Tick & Pick only) ----------
test("Billing Pack shop with no UPI ID: told early on the shop list, shop page, cart and checkout", async () => {
  const list = await buyer("b-pack", [], "/shops");
  await list.until(/Shop pack/);
  const card = (id) => list.run(`document.getElementById("shop-${id}").innerText`);
  assert.ok((await card("pack")).includes(NOT_ONLINE));
  assert.ok(!/Tick & Pick only/.test(await card("pack")));
  assert.match(await card("packok"), /Tick & Pick only/);
  for (const id of ["packok", "none", "good"]) assert.ok(!(await card(id)).includes(NOT_ONLINE), id);

  const page = await buyer("b-pack", [], "/shop?id=pack");
  await page.until(/Ponni Rice/);
  assert.ok((await page.text()).includes(NOT_ONLINE));

  const cart = await buyer("b-pack", [item("pack")], "/cart");
  await cart.until(/Proceed to checkout/);
  await cart.until(`document.body.innerText.includes(${JSON.stringify(NOT_ONLINE)})`);

  const pay = await atCheckout("b-pack", [item("pack")]);
  const c = await choices(pay);
  assert.deepEqual([c.now, c.half, c.door, c.pickup], [false, false, false, false]);
  assert.ok((await pay.text()).includes(NOT_ONLINE));
  await pay.run(`[...document.querySelectorAll("div")].filter((e) => /^Place order/.test(e.innerText?.trim())).pop().click()`);
  await pay.until("window.kvAlerts.length");
  assert.equal((await peekAll("orders")).filter((o) => o.userId === "b-pack").length, 0);
});

test("Billing Pack shop with its own UPI ID: Tick & Pick order works", async () => {
  const p = await atCheckout("b-packok", [item("packok")]);
  const [o] = await place(p, "b-packok");
  assert.deepEqual([o.fulfilment, o.payUpi], ["pickup", "packok@ybl"]);
});

// ---------- My orders ----------
test("7. My orders: each order shows the UPI ID saved in it; half-now shows the half only while unpaid", async () => {
  const pick = { fulfilment: "pickup", deliveryFee: 0, total: 201, paymentMethod: "UPI advance (half now)", advanceAmount: 101, balanceDue: 100 };
  const put = (id, shop, more) => seed(`orders/${id}`, orderOf("b-my", shop, more));
  await put("old001", "none", { total: 333, paymentMethod: "UPI (pay now)", payUpi: KV, payName: "Kadai Veedhi", paymentStatus: "unpaid", createdAt: "2026-12-10T05:00:00.000Z" }); // from before this step
  await put("half01", "good", { ...pick, payUpi: "goodshop@okaxis", payName: "Shop good", paymentStatus: "unpaid", createdAt: "2026-12-30T05:00:00.000Z" });
  await put("paid01", "good", { ...pick, payUpi: "goodshop@okaxis", payName: "Shop good", paymentStatus: "paid", createdAt: "2026-12-29T05:00:00.000Z" });
  await put("full01", "good", { total: 444, paymentMethod: "UPI (pay now)", payUpi: "goodshop@okaxis", payName: "Shop good", paymentStatus: "unpaid", createdAt: "2026-12-28T05:00:00.000Z" });
  const before = JSON.stringify(await peek("orders/old001"));
  const show = async (no) => {
    const p = await open("/login", { user: "b-my" });
    await p.tapText(`Order #${no}`).catch(async () => p.run(`[...document.querySelectorAll("div")].filter((e) => e.innerText?.includes("${no}") && e.children.length < 3).pop().click()`));
    await p.until(/Order again/);
    return p.text();
  };
  const old = await show("OLD001");
  assert.match(old, /Pay ₹333 by UPI/);
  assert.ok(old.includes(KV), "the ID saved in the old order");
  const half = await show("HALF01");
  assert.match(half, /Pay ₹101 by UPI/);
  assert.match(half, /At the shop: ₹100/);
  assert.match(await show("PAID01"), /Paid by UPI - thank you/);
  assert.match(await show("FULL01"), /Pay ₹444 by UPI/);
  assert.equal(JSON.stringify(await peek("orders/old001")), before, "looking at an old order does not change it");
});

// ---------- pay page ----------
test("8. the pay page is Kadai Veedhi's own, and no shop screen links to it", async () => {
  const p = await open("/pay?am=250&note=Test");
  await p.until(/Pay ₹250 by UPI/);
  assert.ok((await p.text()).includes(KV));
  for (const f of [...readdirSync("components/seller").map((x) => `components/seller/${x}`), "app/seller.jsx"]) assert.ok(!/[^/]\/pay\?|payPageLink|reminderLink/.test(readFileSync(f, "utf8")), `${f} links to Kadai Veedhi's pay page`);
});
