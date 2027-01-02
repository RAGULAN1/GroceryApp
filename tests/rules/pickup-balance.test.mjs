// Step C2b: Tick & Pick "half now", goods taken, the rest not paid (COMMON_APP_PLAN.md).
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { askBalanceText, balanceOpen, balanceUnpaid, collectedChanges, notCollected } from "../../lib/pickupBalance.js";
import { fetchShopOrders, updateShopOrder } from "../../lib/shops.js";
import { as, peek, seed, tryUpdate } from "../setup/emulator.mjs";
import { FULL, makeShop, makeTeam, orderOf } from "../setup/shops.mjs";

const half = (more = {}) => orderOf("buyer1", "bal", { fulfilment: "pickup", deliveryFee: 0, total: 201, paymentMethod: "UPI advance (half now)", advanceAmount: 101, paymentStatus: "advance", status: "Delivered", balanceStatus: "due", ...more });
const put = (id, more) => seed(`orders/${id}`, half(more));
const AT = "2027-01-02T10:00:00.000Z";
const paid = (how) => ({ balanceStatus: how, balanceAt: AT, paymentStatus: "paid" });

before(async () => {
  await makeShop("bal", { upiId: "bal@okaxis" });
  await makeShop("other", { upiId: "other@okaxis" });
  await makeTeam("packer", "bal", ["orders", "orders:edit"]);
  await makeTeam("viewer", "bal", ["orders"]);
  await makeTeam("full", "other", FULL);
});

test("the shop: collected with the rest unpaid, asks for it, then it is paid", async () => {
  await put("b1", { status: "Out for Delivery", balanceStatus: "" });
  const change = (c) => as("bal", async () => updateShopOrder((await fetchShopOrders("bal")).find((o) => o.id === "b1").path, c));
  await change({ status: "Delivered", balanceStatus: "due" });
  await change({ balanceStatus: "asked", balanceUpi: "bal@okaxis", balanceAt: AT });
  await change(paid("upi"));
  const o = await peek("orders/b1");
  assert.deepEqual([o.status, o.balanceStatus, o.balanceUpi, o.paymentStatus, o.total], ["Delivered", "upi", "bal@okaxis", "paid", 201]);
});

test("a team member who may change orders can take the cash; others cannot", async () => {
  await put("b2");
  for (const who of ["viewer", "buyer1", "other", "full"]) assert.equal(await tryUpdate(who, "orders/b2", paid("cash")), 403, who);
  assert.equal(await tryUpdate("packer", "orders/b2", paid("cash")), 200);
  assert.equal(await tryUpdate("packer", "orders/b2", paid("upi")), 403, "a second answer is refused");
  assert.equal(await tryUpdate("bal", "orders/b2", { balanceStatus: "due" }), 403, "it cannot be opened again");
});

test("asking for the rest: only after the goods are taken, and only to the shop's own UPI ID", async () => {
  await put("b3");
  const ask = (upi) => ({ balanceStatus: "asked", balanceAt: AT, balanceUpi: upi });
  assert.equal(await tryUpdate("bal", "orders/b3", ask("kadaiveedhi@okaxis")), 403);
  assert.equal(await tryUpdate("bal", "orders/b3", { balanceUpi: "x@okaxis" }), 403);
  assert.equal(await tryUpdate("bal", "orders/b3", ask("bal@okaxis")), 200);
  await put("b4", { status: "Out for Delivery", balanceStatus: "" });
  assert.equal(await tryUpdate("bal", "orders/b4", ask("bal@okaxis")), 403, "not collected");
  await put("b4b", { paymentStatus: "unpaid" });
  assert.equal(await tryUpdate("bal", "orders/b4b", ask("bal@okaxis")), 403, "the advance has not been received");
});

test("only for half-now orders, only the known words, and paid means paid", async () => {
  await put("b5", { advanceAmount: 0 });
  assert.equal(await tryUpdate("bal", "orders/b5", paid("cash")), 403);
  await put("b6");
  assert.equal(await tryUpdate("bal", "orders/b6", paid("credit")), 403, "never marked paid, and only with its credit-book entry (credit-book.test.mjs)");
  assert.equal(await tryUpdate("bal", "orders/b6", { balanceStatus: "cash", balanceAt: AT }), 403, "the order must be marked paid too");
  assert.equal(await tryUpdate("bal", "orders/b6", { paymentStatus: "advance", sellerNote: "ok" }), 200, "older screens still work");
});

test("when the shop is asked: from its closing time on the pickup day, never about old orders", () => {
  const o = { id: "abc123", fulfilment: "pickup", total: 201, advanceAmount: 101, paymentStatus: "advance", status: "Delivered", balanceStatus: "due", deliveryDate: "2027-01-02" };
  const at = (day, h) => new Date(2027, 0, day, h);
  assert.equal(balanceUnpaid(o, "20:00", at(2, 19)), false);
  assert.equal(balanceUnpaid(o, "20:00", at(2, 20)), true);
  assert.equal(balanceUnpaid(o, "20:00", at(3, 9)), true);
  for (const more of [{ balanceStatus: "" }, { balanceStatus: "cash" }, { advanceAmount: 0 }, { fulfilment: "delivery" }, { status: "Cancelled" }]) assert.equal(balanceUnpaid({ ...o, ...more }, "20:00", at(3, 9)), false, JSON.stringify(more));
  assert.equal(balanceOpen({ ...o, balanceStatus: "" }), false, "collected before this step");
  assert.equal(balanceOpen({ ...o, balanceStatus: "", status: "Processing" }), true);
  assert.equal(notCollected({ ...o, status: "Out for Delivery" }, "20:00", at(3, 9)), true);
  assert.equal(notCollected({ ...o, status: "Out for Delivery" }, "20:00", at(2, 12)), false);
  assert.equal(notCollected(o, "20:00", at(3, 9)), false);
  assert.deepEqual(collectedChanges(o), { status: "Delivered" }, "already saved");
  assert.deepEqual(collectedChanges({ ...o, balanceStatus: "" }), { status: "Delivered", balanceStatus: "due" });
  assert.deepEqual(collectedChanges({ ...o, balanceStatus: "", paymentStatus: "paid" }), { status: "Delivered" });
  assert.deepEqual(collectedChanges({ ...o, balanceStatus: "", advanceAmount: 0 }), { status: "Delivered" });
  const msg = askBalanceText({ ...o, items: [{ name: "Ponni Rice", unit: "per kg", price: "67", qty: 3 }] }, { id: "bal", shopName: "Shop bal" });
  for (const x of ["Shop bal", "Ponni Rice", "₹201", "₹101", "₹100", "/login", "மீதி"]) assert.ok(msg.includes(x), x);
  assert.ok(!/Paid by|\/pay\b/.test(msg), msg);
});
