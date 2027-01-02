// Step B4: "Kadai Veedhi - All shops" is groceries only; a hotel is bought from on its own page (COMMON_APP_PLAN.md).
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { inAllShops } from "../../lib/shopTypes.js";
import { seed } from "../setup/emulator.mjs";
import { BILLING_PACK, FULL, makeShop, orderOf, placeOrder } from "../setup/shops.mjs";

const SHOPS = { plain: {}, gro: { shopType: "st-grocery" }, mart: { shopType: "st-grocery-m1" }, hotel: { shopType: "st-hotel" }, wires: { shopType: "st-electrical" }, bakery: { shopType: "st-other-b1" } };
before(async () => {
  await seed("settings/store", { shopName: "Kadai Veedhi", gstin: "", cashOnDelivery: true });
  await Promise.all(Object.entries(SHOPS).map(([id, more]) => makeShop(id, more)));
});

test("an All shops order only for groceries; every type sells on its own page", async () => {
  for (const [id, more] of Object.entries(SHOPS)) {
    const grocery = ["plain", "gro", "mart"].includes(id);
    assert.equal(inAllShops({ ...more, perms: FULL }), grocery, `${id} on the page`);
    assert.equal(await placeOrder("buyer", `all-${id}`, orderOf("buyer", id, { mode: "products", deliveryBy: "kadai" })), grocery ? 200 : 403, `${id} All shops`);
    assert.equal(await placeOrder("buyer", `own-${id}`, orderOf("buyer", id)), 200, `${id} own page`);
  }
});

test("a Billing Pack grocery shop is still not in All shops", () => {
  assert.equal(inAllShops({ perms: BILLING_PACK }), false);
});
