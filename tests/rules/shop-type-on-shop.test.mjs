// Step B2: each shop has a type (COMMON_APP_PLAN.md). Chosen once at sign-up; after that only the Super Admin changes it.
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { shopTypeInfo, typeOf } from "../../lib/shopTypes.js";
import { adminUpdateShop, fetchShop, saveGst, setShopStatus, updateMyShop } from "../../lib/shops.js";
import { OWNER, as, peek, seed, tryCreate, tryUpdate } from "../setup/emulator.mjs";
import { makeShop, makeTeam, orderOf, placeOrder } from "../setup/shops.mjs";

/** The same record as lib/selfSignup.js sends. */
const signUp = (uid, more = {}) => ({
  shopName: "New shop", ownerName: "Owner", mobile: "9876500000", email: "", district: "Erode", area: "Pallipalayam", address: "", open: false, openUntilMs: 0, closeAt: "20:00",
  mustChangePassword: false, ownerUid: uid, status: "pending", createdBy: "self", createdAt: "2027-01-02T00:00:00.000Z", updatedAt: "2027-01-02T00:00:00.000Z", ...more,
});

before(async () => {
  await Promise.all([makeShop("old"), makeShop("hot", { shopType: "st-hotel" }), makeTeam("mgr", "hot", ["settings", "settings:edit", "orders"])]);
  await seed("staff/helper", { active: true, name: "Helper", perms: ["products", "edit", "delete", "orders"] });
});

test("a new shop chooses its type once; an open older page that sends none still works", async () => {
  assert.equal(await tryCreate("n1", "shops", "n1", signUp("n1", { shopType: "st-hotel" })), 200);
  assert.equal(await tryCreate("n2", "shops", "n2", signUp("n2", { shopType: "st-other-lx3f9a" })), 200);
  assert.equal(await tryCreate("n3", "shops", "n3", signUp("n3")), 200);
  assert.equal(typeOf(await peek("shops/n3")).key, "grocery");
  for (const bad of ["hotel", "st-farm", "", "st-hotel-", `st-other-${"a".repeat(40)}`, 5, true]) assert.equal(await tryCreate("n4", "shops", "n4", signUp("n4", { shopType: bad })), 403, String(bad));
  assert.equal(await tryCreate("n4", "shops", "n4", signUp("n4", { shopType: "st-hotel", status: "approved" })), 403, "never approves itself");
  assert.equal(await tryUpdate("n1", "shops/n1", { shopType: "st-grocery" }), 403, "not even while it waits");
  assert.equal(await tryUpdate("n3", "shops/n3", { shopType: "st-hotel" }), 403, "nor adds one later");
  await as(OWNER, () => setShopStatus("n1", "approved"));
  assert.equal((await peek("shops/n1")).shopType, "st-hotel", "approving keeps it");
});

test("an approved shop, its team, staff, another shop, a buyer and a visitor cannot change it", async () => {
  for (const who of ["hot", "mgr", "helper", "old", "buyer", null]) {
    assert.equal(await tryUpdate(who, "shops/hot", { shopType: "st-grocery" }), 403, String(who));
    assert.equal(await tryUpdate(who, "shops/hot", { shopType: "st-grocery", about: "x" }), 403, `${who}, hidden with another change`);
  }
  // the shop's own work goes on
  await as("hot", () => updateMyShop({ about: "Tiffin", shopType: "st-grocery" }));
  await as("hot", () => saveGst("hot", { gstMode: "regular", gstin: "33AAAAA0000A1Z5" }));
  assert.equal(await tryUpdate("mgr", "shops/hot", { open: true }), 200);
  const s = await peek("shops/hot");
  assert.deepEqual([s.shopType, s.about, s.gstMode], ["st-hotel", "Tiffin", "regular"]);
});

test("the Super Admin changes it, only to a type that works", async () => {
  await as(OWNER, () => adminUpdateShop("hot", { shopType: "st-electrical" }));
  assert.equal(typeOf(await as(OWNER, () => fetchShop("hot"))).stock, "counted");
  assert.equal(await tryUpdate(OWNER, "shops/hot", { shopType: "farm" }), 403);
  assert.equal(await tryCreate(OWNER, "shops", "made", { ownerUid: "made", status: "approved", shopName: "M", shopType: "st-other" }), 200);
  assert.equal(await tryCreate(OWNER, "shops", "made2", { ownerUid: "made2", status: "approved", shopName: "M", shopType: "x" }), 403);
});

test("a shop with no type is as before: sells, and its record gets no type by itself", async () => {
  assert.equal(await placeOrder("buyer", "o1", orderOf("buyer", "old")), 200);
  await as("old", () => updateMyShop({ about: "Same" }));
  await as(OWNER, () => adminUpdateShop("old", { about: "Same again" }));
  const s = await peek("shops/old");
  assert.ok(!("shopType" in s));
  assert.equal(shopTypeInfo(s).name, "Grocery");
});

test("the name shown: the owner's own name, a removed one, and one that is not in the list", () => {
  const list = [{ id: "st-hotel", name: "Hotel and mess", parent: "hotel", active: true }, { id: "st-other-a", name: "Bakery", parent: "other", active: false }];
  assert.equal(shopTypeInfo({ shopType: "st-hotel" }, list).name, "Hotel and mess");
  assert.equal(shopTypeInfo({ shopType: "st-other-a" }, list).name, "Bakery");
  assert.equal(shopTypeInfo({ shopType: "st-other-zz" }, list).name, "Others");
  assert.equal(shopTypeInfo({ shopType: "st-hotel-zz" }, list).name, "Hotel and mess");
  assert.equal(shopTypeInfo({}, []).name, "Grocery");
});
