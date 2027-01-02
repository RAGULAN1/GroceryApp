// Step C1: the pickup code for Tick & Pick, from checkout to the shop's counter (COMMON_APP_PLAN.md).
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { closeAll, open } from "../setup/browser.mjs";
import { peek, peekAll, seed } from "../setup/emulator.mjs";
import { FULL, makeShop, makeTeam, orderOf } from "../setup/shops.mjs";
import { buyer, item, makeAll } from "../setup/upi-shops.mjs";

const pick = (id, more = {}) => seed(`orders/${id}`, orderOf("b-code", "code", { fulfilment: "pickup", deliveryFee: 0, total: 120, paymentMethod: "Cash at the shop", status: "Out for Delivery", hasCode: true, ...more }));
const give = (id, code = "4821") => seed(`users/b-code/codes/${id}`, { code });
before(async () => {
  await makeAll();
  await makeShop("code", { upiId: "code@okaxis", pickupCash: true });
  await makeTeam("helper", "code", FULL);
});
after(closeAll);

const inner = (p, id) => p.run(`document.getElementById(${JSON.stringify(id)})?.innerText || ""`);
const noEnglish = (s) => assert.ok(/[஀-௿]/.test(s) && !/[a-z]{3,}/i.test(s), s);
const field = async (id, k, want) => {
  for (let i = 0; i < 50 && (await peek(`orders/${id}`))[k] !== want; i++) await new Promise((r) => setTimeout(r, 200));
  assert.equal((await peek(`orders/${id}`))[k], want);
};
const orders = async (user, id, more = {}) => {
  const p = await open("/shop", { user, ...more });
  await p.until("!!document.getElementById('shop-dashboard')");
  await (more.width ? p.tapText("📦 ஆர்டர்கள்") : p.tap("menu-orders")); // the phone has no side menu
  await p.tap("orders-show-all");
  await p.until(`!!document.getElementById('order-${id}')`);
  return p;
};
const myOrder = async (no, more = {}) => {
  const p = await open("/login", { user: "b-code", ...more });
  await p.until(`document.body.innerText.includes("${no}")`);
  await p.run(`[...document.querySelectorAll("div")].filter((e) => e.innerText?.includes("${no}") && e.children.length < 3).pop().click()`);
  await p.until(`[...document.querySelectorAll("[id^=reorder-]")].length`);
  return p;
};
const placed = async (uid, { pickup }) => {
  const p = await buyer(uid, [item("code")]);
  await p.until(/Place order/);
  await p.until("!/Loading/.test(document.body.innerText)");
  await new Promise((r) => setTimeout(r, 1200));
  if (pickup) await p.tap("fulfil-pickup");
  await p.run(`[...document.querySelectorAll("div")].filter((e) => /^\\d+ [AP]M - \\d+ [AP]M$/.test(e.innerText?.trim())).pop().click()`);
  await new Promise((r) => setTimeout(r, 200));
  await p.run(`[...document.querySelectorAll("div")].filter((e) => /^Place order/.test(e.innerText?.trim())).pop().click()`);
  await p.until(`location.pathname === "/order-confirmed" || window.kvAlerts.length`);
  assert.deepEqual(await p.alerts(), []);
  const ids = await p.run(`new URLSearchParams(location.search).get("id")`);
  return { p, id: ids, order: (await peekAll("orders")).find((o) => o.userId === uid) };
};

test("checkout: a Tick & Pick order gets a private code, shown at once and not on the order", async () => {
  const { p, id, order } = await placed("b-new", { pickup: true });
  assert.equal(order.hasCode, true);
  assert.ok(!("deliveryCode" in order));
  const { code } = await peek(`users/b-new/codes/${id}`);
  assert.match(code, /^\d{4}$/);
  await p.until(`!!document.getElementById('code-${id}')`);
  const box = await inner(p, `code-${id}`);
  assert.ok(box.includes(code) && /Pickup code/.test(box) && /at the shop/.test(box), box);
});

test("checkout: a delivery order keeps its delivery code as before", async () => {
  const { p, id, order } = await placed("b-del", { pickup: false });
  assert.deepEqual([order.fulfilment, order.hasCode], ["delivery", true]);
  assert.match((await peek(`users/b-del/codes/${id}`)).code, /^\d{4}$/);
  assert.ok(!/Pickup code/.test(await p.text()));
});

test("the shop: a wrong code is refused with a clear message, the right code finishes the order", async () => {
  await pick("cod001");
  await give("cod001");
  const b = await myOrder("COD001");
  await b.until("!!document.getElementById('code-cod001')");
  assert.match(await inner(b, "code-cod001"), /Pickup code\s+4821/);
  for (const who of ["code", "helper"]) assert.ok(!(await (await orders(who, "cod001")).text()).includes("4821"), "the shop never sees it");
  const p = await orders("code", "cod001");
  await p.tap("code-ok-cod001");
  assert.equal((await peek("orders/cod001")).status, "Out for Delivery", "nothing happens with an empty box");
  await p.type("#code-in-cod001", "1234");
  await p.tap("code-ok-cod001");
  await p.until("window.kvAlerts.length");
  assert.match((await p.alerts()).join(" "), /This code is not right/);
  assert.equal((await peek("orders/cod001")).status, "Out for Delivery");
  await p.type("#code-in-cod001", "4821");
  await p.tap("code-ok-cod001");
  await field("cod001", "status", "Delivered");
  await p.until("!document.getElementById('pickup-code-cod001')");
  assert.equal(await (await myOrder("COD001")).has("code-cod001"), false, "the code is not shown after that");
});

test("no code: a team member cannot finish it, the shop owner writes a reason and it stays on the order", async () => {
  await pick("non001");
  await give("non001");
  const h = await orders("helper", "non001");
  assert.match(await inner(h, "pickup-code-non001"), /Only the shop owner/);
  assert.equal(await h.has("no-code-non001"), false);
  const p = await orders("code", "non001");
  await p.tap("no-code-non001");
  await p.tap("reason-ok-non001");
  assert.equal((await peek("orders/non001")).status, "Out for Delivery", "a reason is needed");
  await p.type("#reason-non001", "Phone battery is dead");
  await p.tap("reason-ok-non001");
  await field("non001", "status", "Delivered");
  await p.until("!!document.getElementById('no-code-why-non001')");
  assert.match(await inner(p, "no-code-why-non001"), /Phone battery is dead/);
});

test("half now: with the code, the rest is asked for as before", async () => {
  await pick("hal001", { total: 180, paymentMethod: "UPI advance (half now)", advanceAmount: 90, paymentStatus: "advance", deliveryDate: "2099-01-01" });
  await give("hal001");
  const p = await orders("helper", "hal001");
  await p.type("#code-in-hal001", "4821");
  await p.tap("code-ok-hal001");
  await field("hal001", "balanceStatus", "due");
  await p.until("!!document.getElementById('bal-ask-hal001')");
});

test("an older order without a code has the same button as before", async () => {
  await pick("old001", { hasCode: false });
  const p = await orders("helper", "old001");
  assert.equal(await p.has("pickup-code-old001"), false);
  await p.run(`[...document.querySelectorAll("#order-old001 div")].filter((e) => /Collected by customer/.test(e.innerText)).pop().click()`);
  await field("old001", "status", "Delivered");
});

test("Tamil: the buyer's code and the shop's box", async () => {
  await pick("tam001");
  await give("tam001");
  const b = await myOrder("TAM001", { lang: "ta" });
  await b.until("!!document.getElementById('code-tam001')");
  noEnglish(await inner(b, "code-tam001"));
  const p = await orders("code", "tam001", { lang: "ta", width: 390 });
  await p.tap("no-code-tam001");
  noEnglish(await inner(p, "pickup-code-tam001"));
  if (process.env.LOOK) {
    await p.run(`document.getElementById("pickup-code-tam001").scrollIntoView({ block: "center" })`);
    await p.shot(`${process.env.LOOK}/c1-shop.png`);
    await b.run(`document.getElementById("code-tam001").scrollIntoView({ block: "center" })`);
    await b.shot(`${process.env.LOOK}/c1-buyer.png`);
  }
});
