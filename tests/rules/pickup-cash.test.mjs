// Step C2: full payment at the shop for Tick & Pick (COMMON_APP_PLAN.md). Off by default; only the shop admin turns it on.
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { fetchMyShop, updateMyShop } from "../../lib/shops.js";
import { OWNER, as, peek, seed, tryCreate, tryUpdate } from "../setup/emulator.mjs";
import { BILLING_PACK, FULL, makeShop, makeTeam, orderOf, placeOrder } from "../setup/shops.mjs";

const METHOD = "Cash at the shop";
const pick = (shop, more = {}) => orderOf("buyer1", shop, { fulfilment: "pickup", deliveryFee: 0, total: 120, paymentMethod: METHOD, ...more });
let n = 0;
const place = (order) => placeOrder("buyer1", `c${++n}`, order);

before(async () => {
  await makeShop("off");
  await makeShop("on", { pickupCash: true });
  await makeShop("packon", { pickupCash: true, perms: BILLING_PACK });
  await makeShop("other");
  await makeShop("noset", { perms: FULL.filter((k) => k !== "settings:edit") });
  await makeTeam("manager", "off", FULL);
});

test("off: an order to pay at the shop is refused; the two UPI payments work", async () => {
  assert.equal(await place(pick("off")), 403);
  assert.equal(await place(pick("off", { paymentMethod: "Cash on Delivery" })), 403, "other words for the same thing");
  assert.equal(await place(pick("off", { paymentMethod: "" })), 403);
  assert.equal(await place(pick("off", { mode: "products" })), 403, "from the All shops cart");
  assert.equal(await place(pick("off", { paymentMethod: "UPI (pay now)" })), 200);
  assert.equal(await place(pick("off", { paymentMethod: "UPI advance (half now)", advanceAmount: 60 })), 200);
});

test("on: the order is accepted, also for a Billing Pack shop and from the All shops cart", async () => {
  assert.equal(await place(pick("on")), 200);
  assert.equal(await place(pick("packon")), 200);
  assert.equal(await place(pick("on", { mode: "products" })), 200);
  assert.equal(await place(pick("on", { paymentMethod: "UPI (pay now)" })), 200);
});

test("only for Tick & Pick from a partner shop: refused for a delivery and for Kadai Veedhi's own order", async () => {
  assert.equal(await place(pick("on", { fulfilment: "delivery" })), 403);
  const own = pick("on");
  delete own.shopId;
  delete own.shopName;
  assert.equal(await place(own), 403);
  assert.equal(await place(orderOf("buyer1", "off")), 200, "cash on delivery is unchanged");
});

test("the shop admin and the Super Admin turn it on and off", async () => {
  await as("off", async () => {
    await fetchMyShop();
    assert.equal((await updateMyShop({ pickupCash: true, minOrder: "50" })).pickupCash, true);
  });
  assert.equal((await peek("shops/off")).pickupCash, true);
  assert.equal(await tryUpdate(OWNER, "shops/off", { pickupCash: false }), 200);
  assert.equal(await tryUpdate("off", "shops/off", { pickupCash: "yes" }), 403, "only on or off");
});

test("a team member, a buyer, another shop and a shop without the settings tick cannot change it", async () => {
  await seed("shops/off", { ...(await peek("shops/off")), pickupCash: false });
  for (const who of ["manager", "buyer1", "other"]) assert.equal(await tryUpdate(who, "shops/off", { pickupCash: true }), 403, who);
  assert.equal(await tryUpdate("noset", "shops/noset", { pickupCash: true }), 403);
  assert.equal(await tryUpdate("manager", "shops/off", { minOrder: "75" }), 200, "the manager still changes other settings");
});

test("a new shop cannot sign itself up with it turned on", async () => {
  const form = { ownerUid: "newshop", status: "pending", createdBy: "self", createdAt: "", shopName: "New", mobile: "9000000077" };
  assert.equal(await tryCreate("newshop", "shops", "newshop", { ...form, pickupCash: true }), 403);
  assert.equal(await tryCreate("newshop", "shops", "newshop", form), 200);
});
