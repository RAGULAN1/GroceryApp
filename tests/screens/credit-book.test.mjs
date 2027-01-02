// Step D1 on the real screens: who can do what with the shop's credit book (COMMON_APP_PLAN.md).
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { closeAll, open } from "../setup/browser.mjs";
import { peek, peekAll, seed } from "../setup/emulator.mjs";
import { FULL, makeShop, makeTeam, orderOf } from "../setup/shops.mjs";

const P = "9000000011";
before(async () => {
  await makeShop("cb1", { upiId: "cb1@okaxis" });
  await makeTeam("cbman", "cb1", FULL);
  await seed(`shops/cb1/creditBook/${P}`, { name: "Murugan", phone: P, balance: 500, active: true, updatedAt: "" });
});
after(closeAll);

const shop = async (user, menu, group) => {
  const p = await open("/shop", { user });
  await p.until("!!document.getElementById('shop-dashboard')");
  if (!(await p.has(`menu-${menu}`))) await p.tap(`menu-group-${group}`);
  await p.tap(`menu-${menu}`);
  return p;
};
const bill = async (p, phone, name) => {
  await p.type("#bill-search", "Ponni");
  await p.tap("tile-rice");
  await p.tap("pay-credit");
  await p.type("#bill-phone", phone);
  await p.type("#bill-name", name);
};
const until = async (fn) => {
  for (let i = 0; i < 50; i++) if (await fn()) return; else await new Promise((r) => setTimeout(r, 200));
  assert.fail("not saved");
};
const balance = async (phone = P) => (await peek(`shops/cb1/creditBook/${phone}`))?.balance;

test("a billing person: a credit bill on an open book; not for a new customer; cannot record a payment or cancel the bill", async () => {
  const p = await shop("cbman", "billing", "g-billing");
  await bill(p, P, "Murugan");
  await p.until(/₹500 → ₹560/);
  await p.tap("bill-save");
  await until(async () => (await balance()) === 560);
  const [made] = await peekAll("shops/cb1/bills");
  await p.until(`!!document.getElementById("hist-${made.id}")`);
  await p.run(`[...document.querySelectorAll("#hist-${made.id} div")].filter((e) => e.innerText?.trim() === "✕").pop().click()`);
  await p.until("window.kvAlerts.length");
  assert.match(JSON.stringify(await p.alerts()), /Only the shop owner can cancel/);
  assert.equal(await balance(), 560);

  const n = await shop("cbman", "billing", "g-billing");
  await bill(n, "9000000012", "New");
  await n.until(/no credit book. Only the shop owner/);
  await n.tap("bill-save");
  await n.until("window.kvAlerts.length");
  assert.equal((await peekAll("shops/cb1/bills")).length, 1);

  const c = await shop("cbman", "credit", "g-billing");
  await c.until("!!document.getElementById('credit-owner-only')");
  assert.equal(await c.has("credit-add"), false);
  await c.tap(`credit-row-${P}`);
  await c.until("!!document.getElementById('credit-remind')");
  assert.equal(await c.has("credit-pay"), false);
});

test("the shop owner: payment, then cancels the credit bill", async () => {
  const c = await shop("cb1", "credit", "g-billing");
  await c.tap(`credit-row-${P}`);
  await c.tap("credit-pay");
  await c.type("#cf-amount", "100");
  await c.tap("cf-save");
  await until(async () => (await balance()) === 460);
  const p = await shop("cb1", "billing", "g-billing");
  const [made] = await peekAll("shops/cb1/bills");
  await p.until(`!!document.getElementById("hist-${made.id}")`);
  await p.run(`[...document.querySelectorAll("#hist-${made.id} div")].filter((e) => e.innerText?.trim() === "✕").pop().click()`);
  await until(async () => (await balance()) === 400 || (await p.alerts()).length > 1);
  assert.equal(await balance(), 400);
  assert.equal((await peek(`shops/cb1/bills/${made.id}`)).status, "void");
});

test("Tick & Pick rest not paid: the owner adds it to the credit book, the team has no such button, the buyer is told", async () => {
  await seed("orders/cbo001", orderOf("b-cb", "cb1", { phone: P, fulfilment: "pickup", deliveryFee: 0, total: 180, paymentMethod: "UPI advance (half now)", advanceAmount: 90, paymentStatus: "advance", status: "Delivered", balanceStatus: "due", deliveryDate: "2026-12-20" }));
  const orders = async (user) => {
    const p = await shop(user, "orders");
    await p.tap("orders-show-balance");
    await p.until("!!document.getElementById('balance-cbo001')");
    return p;
  };
  assert.equal(await (await orders("cbman")).has("bal-credit-cbo001"), false);
  const p = await orders("cb1");
  await p.tap("bal-credit-cbo001");
  await until(async () => (await peek("orders/cbo001")).balanceStatus === "credit");
  assert.equal(await balance(), 490);
  assert.match(JSON.stringify(await p.alerts()), /₹90/);
  const b = await open("/login", { user: "b-cb" });
  await b.until(/in your credit book at the shop/).catch(async () => {
    await b.tapText("Tap to see items ▾");
    await b.until(/in your credit book at the shop/);
  });
  assert.equal(await b.has("upi-box"), false);
});
