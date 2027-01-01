// Step C2b: the shop is asked what to do when the rest of a half-now order is not paid (COMMON_APP_PLAN.md).
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { closeAll, open } from "../setup/browser.mjs";
import { peek, seed } from "../setup/emulator.mjs";
import { makeShop, orderOf } from "../setup/shops.mjs";

const OLD = "2026-12-20";
const half = { fulfilment: "pickup", deliveryFee: 0, total: 180, paymentMethod: "UPI advance (half now)", advanceAmount: 90, payUpi: "old@okaxis", payName: "Shop", paymentStatus: "advance", status: "Delivered", balanceStatus: "due", deliveryDate: OLD, createdAt: `${OLD}T05:00:00.000Z`, items: JSON.stringify([{ id: "x~rice", name: "Ponni Rice", unit: "per kg", price: "60", qty: 3 }]) };
const put = (shop, id, more = {}) => seed(`orders/${id}`, orderOf("b-bal", shop, { ...half, ...more }));
before(async () => {
  for (const id of ["ask", "cash", "late", "old", "ta"]) await makeShop(id, { upiId: `${id}@okaxis` });
  await makeShop("noid", { upiId: "" });
});
after(closeAll);

const dash = async (id, more = {}) => {
  const p = await open("/shop", { user: id, ...more });
  await p.until("!!document.getElementById('shop-dashboard')");
  await p.until(`!/…/.test(document.getElementById("dash-orders").innerText)`);
  return p;
};
const inner = (p, id) => p.run(`document.getElementById(${JSON.stringify(id)})?.innerText || ""`);
const field = async (id, k, want) => {
  for (let i = 0; i < 50 && (await peek(`orders/${id}`))[k] !== want; i++) await new Promise((r) => setTimeout(r, 200));
  assert.equal((await peek(`orders/${id}`))[k], want);
};
const myOrder = async (no, more = {}) => {
  const p = await open("/login", { user: "b-bal", ...more });
  await p.until(`document.body.innerText.includes("${no}")`);
  await p.run(`[...document.querySelectorAll("div")].filter((e) => e.innerText?.includes("${no}") && e.children.length < 3).pop().click()`);
  await p.until(`[...document.querySelectorAll("[id^=reorder-]")].length`);
  return p;
};

test("Dashboard asks; Ask to pay online now sends the bill and the buyer can pay the rest; then it is received", async () => {
  await put("ask", "ask001");
  const before1 = await myOrder("ASK001");
  assert.equal(await before1.has("upi-box"), false, "no payment is asked before the shop asks");
  const p = await dash("ask");
  const card = await inner(p, "dash-balance");
  assert.match(card, /Balance not paid: ₹90/);
  assert.match(card, /What do you want to do/);
  await p.tap("dash-balance");
  await p.until("!!document.getElementById('balance-ask001')");
  assert.match(await inner(p, "balance-ask001"), /₹90/);
  assert.ok(!/Mark as paid/.test(await inner(p, "order-ask001")));
  await p.tap("bal-ask-ask001");
  await field("ask001", "balanceStatus", "asked");
  await p.until("window.kvOpened.length");
  const msg = decodeURIComponent((await p.opened()).pop());
  for (const x of ["phone=919000000001", "Ponni Rice", "₹180", "₹90", "/login"]) assert.ok(msg.includes(x), x);
  assert.equal((await peek("orders/ask001")).balanceUpi, "ask@okaxis");

  const b = await myOrder("ASK001");
  await b.until("!!document.getElementById('upi-box')");
  const t = await b.text();
  assert.match(t, /Pay ₹90 by UPI/);
  assert.ok(t.includes("ask@okaxis") && !t.includes("old@okaxis"), "the shop's UPI ID of today");

  await p.tap("bal-upi-ask001");
  await field("ask001", "balanceStatus", "upi");
  assert.equal((await peek("orders/ask001")).paymentStatus, "paid");
  assert.match(await (await myOrder("ASK001")).text(), /Paid by UPI - thank you/);
});

test("Paid in cash: counted in today's Day closing, also for an order of an earlier day; the question goes away", async () => {
  await put("cash", "cas001");
  await put("cash", "cas002", { createdAt: new Date().toISOString() });
  const p = await dash("cash");
  assert.match(await inner(p, "dash-balance"), /₹180/); // 90 + 90
  await p.tap("dash-balance");
  for (const id of ["cas001", "cas002"]) {
    await p.tap(`bal-cash-${id}`);
    await field(id, "balanceStatus", "cash");
  }
  assert.ok(!/Paid by UPI/.test(await (await myOrder("CAS001")).text()), "the buyer paid cash");
  const d = await dash("cash");
  assert.equal(await d.has("dash-balance"), false);
  await d.tap("menu-group-g-reports").catch(() => {});
  if (!(await d.has("menu-dayclose"))) await d.tap("menu-group-g-billing");
  await d.tap("menu-dayclose");
  await d.until("!!document.getElementById('close-should')");
  assert.match(await inner(d, "close-should"), /₹180/);
});

test("Collected: the rest is open at once on the order; if it was paid first, nothing is asked", async () => {
  await put("late", "lat001", { status: "Out for Delivery", balanceStatus: "", deliveryDate: "2099-01-01" });
  await put("late", "lat002", { status: "Out for Delivery", balanceStatus: "", deliveryDate: "2099-01-01" });
  const p = await dash("late");
  assert.equal(await p.has("dash-balance"), false);
  await p.tap("menu-orders");
  await p.tapText("All (2)");
  assert.equal(await p.has("bal-ask-lat001"), false, "not before the goods are taken");
  const collect = (id) => p.run(`[...document.querySelectorAll("#order-${id} div")].filter((e) => /Collected by customer/.test(e.innerText)).pop().click()`);
  await collect("lat001");
  await field("lat001", "balanceStatus", "due");
  await p.until("!!document.getElementById('bal-ask-lat001')");
  await p.tap("bal-cash-lat002");
  await field("lat002", "balanceStatus", "cash");
  await p.until("!document.getElementById('balance-lat002')");
  await collect("lat002");
  await field("lat002", "status", "Delivered");
  assert.equal((await peek("orders/lat002")).balanceStatus, "cash");
  assert.equal(await (await dash("late")).has("dash-balance"), false, "the pickup day is not over");
});

test("not collected: listed after the pickup day, can be cancelled, no online payment of the rest", async () => {
  await put("old", "ncl001", { status: "Out for Delivery", balanceStatus: "" });
  await put("old", "ncl002", { balanceStatus: "" }); // collected before this step: left alone
  const p = await dash("old");
  assert.equal(await p.has("dash-balance"), false);
  assert.match(await inner(p, "dash-notcollected"), /1/);
  await p.tap("dash-notcollected");
  await p.until("!!document.getElementById('notcollected-ncl001')");
  assert.match(await inner(p, "notcollected-ncl001"), /Not collected/);
  assert.match(await inner(p, "notcollected-ncl001"), /₹90/); // the advance the shop has
  assert.equal(await p.has("bal-ask-ncl001"), false);
  assert.equal(await p.has("order-ncl002"), false);
  await p.tap("cancel-ncl001");
  await field("ncl001", "status", "Cancelled");
});

test("a shop with no UPI ID: no Ask to pay online, cash works", async () => {
  await put("noid", "nid001");
  const p = await dash("noid");
  await p.tap("dash-balance");
  await p.until("!!document.getElementById('bal-cash-nid001')");
  assert.equal(await p.has("bal-ask-nid001"), false);
});

test("Tamil: dashboard, order and My orders", async () => {
  await put("ta", "tam001", { balanceStatus: "asked", balanceUpi: "ta@okaxis" });
  const p = await dash("ta", { lang: "ta" });
  const noEnglish = (s) => assert.ok(/[஀-௿]/.test(s) && !/[a-z]{4,}/i.test(s.replace(/WhatsApp|Kumar/g, "")), s);
  noEnglish(await inner(p, "dash-balance"));
  await p.tap("dash-balance");
  await p.until("!!document.getElementById('balance-tam001')");
  noEnglish(await inner(p, "balance-tam001"));
  const b = await myOrder("TAM001", { lang: "ta" });
  noEnglish(await inner(b, "my-balance"));
});
