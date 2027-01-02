// Step C1: the pickup code for Tick & Pick (COMMON_APP_PLAN.md). The shop types the customer's code; the rules compare it.
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { codeOf, myPickupCode, saveMyCodes } from "../../lib/deliveryProof.js";
import { collectedChanges } from "../../lib/pickupBalance.js";
import { fetchShopOrders, updateShopOrder } from "../../lib/shops.js";
import { OWNER, as, peek, seed, tryRead, tryUpdate } from "../setup/emulator.mjs";
import { FULL, makeShop, makeTeam, orderOf, placeOrder } from "../setup/shops.mjs";

const pick = (more = {}) => orderOf("buyer1", "pc", { fulfilment: "pickup", deliveryFee: 0, total: 120, paymentMethod: "UPI (pay now)", status: "Out for Delivery", hasCode: true, ...more });
const put = async (id, more, code = "4821") => {
  await seed(`orders/${id}`, pick(more));
  if (code) await seed(`users/buyer1/codes/${id}`, { code });
};
const done = (more) => ({ status: "Delivered", ...more });
const status = async (id) => (await peek(`orders/${id}`)).status;

before(async () => {
  await makeShop("pc", { upiId: "pc@okaxis" });
  await makeShop("other");
  await makeTeam("packer", "pc", ["orders", "orders:edit"]);
  await makeTeam("viewer", "pc", ["orders"]);
  await makeTeam("full", "other", FULL);
});

test("wrong code refused, right code accepted: the shop owner and a team member", async () => {
  for (const who of ["pc", "packer"]) {
    const id = `a-${who}`;
    await put(id);
    for (const bad of ["0000", "482", "", 4821]) assert.equal(await tryUpdate(who, `orders/${id}`, done({ deliveryCode: bad })), 403, `${who} ${bad}`);
    assert.equal(await tryUpdate(who, `orders/${id}`, done()), 403, "no code");
    assert.equal(await status(id), "Out for Delivery");
    assert.equal(await tryUpdate(who, `orders/${id}`, done({ deliveryCode: "4821" })), 200, who);
  }
});

test("the code is needed from every step, and nobody else can use it", async () => {
  for (const from of ["Placed", "Processing"]) {
    await put(`s-${from}`, { status: from });
    assert.equal(await tryUpdate("pc", `orders/s-${from}`, done()), 403, from);
  }
  await put("s1");
  for (const who of ["other", "full", "viewer", "buyer1"]) assert.equal(await tryUpdate(who, "orders/s1", done({ deliveryCode: "4821" })), 403, who);
  assert.equal(await tryUpdate("pc", "orders/s1", done({ hasCode: false })), 403, "the shop cannot switch the code off");
  assert.equal(await tryUpdate("pc", "orders/s1", { fulfilment: "delivery" }), 403);
});

test("the shop and its team cannot read the code; the customer and the Super Admin can", async () => {
  await put("r1");
  for (const who of ["pc", "packer", "other", "buyer2"]) {
    assert.equal(await tryRead(who, "users/buyer1/codes/r1"), 403, who);
    assert.equal(await tryRead(who, "users/buyer1/codes"), 403, who);
  }
  for (const who of ["buyer1", OWNER]) assert.equal(await tryRead(who, "users/buyer1/codes/r1"), 200);
});

test("without the code: only the shop owner, and only with a reason", async () => {
  await put("w1");
  const why = { noCodeReason: "Phone battery is dead" };
  assert.equal(await tryUpdate("packer", "orders/w1", done(why)), 403, "a team member");
  for (const bad of ["", "  ", "no", "x".repeat(201), 12345]) assert.equal(await tryUpdate("pc", "orders/w1", done({ noCodeReason: bad })), 403, String(bad).slice(0, 9));
  assert.equal(await tryUpdate("pc", "orders/w1", done({ ...why, deliveryCode: "0000" })), 403, "a wrong code is not hidden behind a reason");
  assert.equal(await tryUpdate("pc", "orders/w1", why), 403, "only when the order is finished");
  assert.equal(await tryUpdate("pc", "orders/w1", done(why)), 200);
  assert.equal(await tryUpdate("pc", "orders/w1", { noCodeReason: "Another reason" }), 403, "the reason is not changed later");
  await put("w2", {}, "");
  assert.equal(await tryUpdate("pc", "orders/w2", done({ deliveryCode: "4821" })), 403, "the code was never saved");
  assert.equal(await tryUpdate("pc", "orders/w2", done(why)), 200);
});

test("other changes need no code: ready, paid, cancel; and after it is collected", async () => {
  await put("o1", { status: "Processing" });
  assert.equal(await tryUpdate("packer", "orders/o1", { status: "Out for Delivery" }), 200);
  assert.equal(await tryUpdate("packer", "orders/o1", { paymentStatus: "paid", paidAt: "x" }), 200);
  await put("o2");
  assert.equal(await tryUpdate("pc", "orders/o2", { status: "Cancelled" }), 200);
  await put("o3");
  assert.equal(await tryUpdate("pc", "orders/o3", done({ deliveryCode: "4821" })), 200);
  assert.equal(await tryUpdate("packer", "orders/o3", { paymentStatus: "paid", paidAt: "x" }), 200, "marked paid later");
});

test("orders placed before this step, and deliveries, finish as before", async () => {
  await put("p1", { hasCode: undefined }, "");
  assert.equal(await tryUpdate("packer", "orders/p1", done()), 200);
  await put("p2", { fulfilment: "delivery" });
  assert.equal(await tryUpdate("packer", "orders/p2", done()), 200, "the shop's own delivery boy");
  await put("p3");
  assert.equal(await tryUpdate(OWNER, "orders/p3", done()), 200, "the Super Admin");
});

test("through the app's own code: the buyer's code, half now with the rest unpaid, and a missing code made again", async () => {
  assert.equal(await placeOrder("buyer1", "app1", pick({ status: "Placed" })), 200, "a buyer can place it");
  await put("app2", { paymentMethod: "UPI advance (half now)", advanceAmount: 60, paymentStatus: "advance" }, "");
  await as("buyer1", async () => {
    await saveMyCodes("buyer1", ["app2"], "7350");
    assert.equal(await codeOf("buyer1", "app2"), "7350");
    assert.equal(await myPickupCode("buyer1", "app2"), "7350", "an existing code is not changed");
  });
  await as("packer", async () => {
    const o = (await fetchShopOrders("pc")).find((x) => x.id === "app2");
    assert.equal(o.hasCode, true);
    await assert.rejects(updateShopOrder(o.path, { ...collectedChanges(o), deliveryCode: "7351" }), (e) => e.status === 403);
    await updateShopOrder(o.path, { ...collectedChanges(o), deliveryCode: "7350" });
  });
  const o = await peek("orders/app2");
  assert.deepEqual([o.status, o.balanceStatus, o.deliveryCode], ["Delivered", "due", "7350"]);
  await put("app3", {}, "");
  const made = await as("buyer1", () => myPickupCode("buyer1", "app3"));
  assert.match(made, /^\d{4}$/);
  assert.equal(await tryUpdate("packer", "orders/app3", done({ deliveryCode: made })), 200);
});
