// Problems in the live app that COMMON_APP_PLAN.md fixes later. Each test says what SHOULD happen, so it fails today.
// "todo" keeps the run green. When a step is done, remove its todo: the test then guards the fix.
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { saveBill, voidBill } from "../../lib/bills.js";
import { as, peek, seed, tryUpdate } from "../setup/emulator.mjs";
import { makeShop, makeTeam, orderOf, placeOrder } from "../setup/shops.mjs";

before(async () => {
  await makeShop("shopx");
  await makeTeam("cashier", "shopx", ["billing", "billing:add", "sales"]);
  await seed("shops/shopx/creditBook/9000000011", { name: "Murugan", phone: "9000000011", balance: 500, active: true, updatedAt: "" });
  await seed("credit/buyer1", { name: "Kumar", phone: "9000000001", active: true, limit: 5000, dueDay: 10, balance: 0 });
});

test("D1: a billing person cannot set a credit balance", { todo: "step D1" }, async () => {
  const status = await tryUpdate("cashier", "shops/shopx/creditBook/9000000011", { balance: 0 });
  assert.ok(status === 403, "today a billing person can set any balance");
});

test("S1: cancelling a counter bill puts the stock back", { todo: "step S1" }, async () => {
  const bill = await as("shopx", () => saveBill("shopx", { lines: [{ listingId: "rice", name: "Ponni Rice", unit: "per kg", price: "60", qty: 3, tracked: true }], payment: "cash" }));
  await as("shopx", () => voidBill("shopx", bill.id));
  const { stockQty } = await peek("shops/shopx/products/rice");
  assert.ok(stockQty === 10, `today the stock stays at ${stockQty}, it should be 10`);
});

test("D5: Kadai Veedhi's credit book cannot pay another shop's order", { todo: "step D5" }, async () => {
  const status = await placeOrder("buyer1", "c1", orderOf("buyer1", "shopx", { paymentMethod: "Credit book" }));
  assert.ok(status === 403, "today this order is accepted");
});

test("0.3 part 2: a partner shop's UPI order cannot carry Kadai Veedhi's UPI ID", { todo: "step 0.3 part 2, a week after the website" }, async () => {
  await seed("shops/shopx", { ...(await peek("shops/shopx")), upiId: "shopx@okaxis" });
  const upi = (id, payUpi, more) => placeOrder("buyer1", id, orderOf("buyer1", "shopx", { paymentMethod: "UPI (pay now)", payUpi, paymentStatus: "unpaid", ...more }));
  assert.equal(await upi("u1", "shopx@okaxis"), 200, "the shop's own ID");
  assert.equal(await upi("u2", "kadaiveedhi@okaxis", { mode: "products", deliveryBy: "kadai" }), 200, "All shops, Kadai Veedhi delivers");
  assert.ok((await upi("u3", "kadaiveedhi@okaxis")) === 403, "today Kadai Veedhi's ID is accepted for a shop's order");
  assert.equal(await upi("u4", "kadaiveedhi@okaxis", { mode: "products", fulfilment: "pickup" }), 403, "All shops, Tick & Pick");
});
