// One shop cannot see or change another shop's private data. Buyers and visitors see none of it.
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { OWNER, seed, tryCreate, tryDelete, tryListEverywhere, tryRead, tryUpdate } from "../setup/emulator.mjs";
import { FULL, makeShop, makeTeam, orderOf, placeOrder } from "../setup/shops.mjs";

const at = "2026-12-20T05:00:00.000Z";
// collection, id, a correct record, one change to try
const PRIVATE = [
  ["bills", "B-00001", { billNo: 1, createdAt: at, items: "[]", total: 100, status: "paid" }, { status: "void", voidedAt: at }],
  ["creditBook", "9000000011", { name: "Murugan", phone: "9000000011", balance: 500, active: true, updatedAt: at }, { balance: 0 }],
  ["creditEntries", "e1", { phone: "9000000011", type: "payment", amount: 50, billId: "", mode: "cash", note: "", at, by: "" }, { amount: 1 }],
  ["suppliers", "s1", { name: "Ganesh Traders", phone: "9000000021", items: "", gstin: "", active: true, createdAt: at, updatedAt: at }, { name: "X" }],
  ["supplierDues", "d1", { supplierId: "s1", supplierName: "Ganesh Traders", type: "bill", amount: 900, billNo: "", mode: "", note: "", day: "2026-12-20", at, by: "" }, { amount: 1 }],
  ["expenses", "x1", { kind: "rent", amount: 5000, note: "", day: "2026-12-20", active: true, createdAt: at, by: "" }, { amount: 1 }],
  ["stockIns", "i1", { listingId: "rice", name: "Ponni Rice", unit: "kg", qty: 5, buyRate: 50, total: 250, createdAt: at, by: "" }, { qty: 1 }],
  ["purchaseOrders", "p1", { supplierId: "s1", supplierName: "Ganesh Traders", supplierPhone: "9000000021", items: "[]", count: 1, status: "open", day: "2026-12-20", at, by: "" }, { status: "cancelled", received: "" }],
  ["workers", "w1", { name: "Ravi", phone: "", salary: 9000, active: true, createdAt: at }, { salary: 1 }],
  ["counterPoints", "9000000011", { name: "Murugan", phone: "9000000011", points: 10, updatedAt: at }, { points: 0 }],
  ["meta", "counter", { billNo: 1 }, { billNo: 99 }],
];

before(async () => {
  await Promise.all([makeShop("shopa"), makeShop("shopb"), makeTeam("teama", "shopa", FULL)]);
  await Promise.all(PRIVATE.map(([c, id, data]) => seed(`shops/shopb/${c}/${id}`, data)));
});

for (const [coll, id, data, change] of PRIVATE) {
  test(`${coll}: only its own shop and the Super Admin can open it`, async () => {
    const path = `shops/shopb/${coll}/${id}`;
    assert.equal(await tryRead("shopb", path), 200, "its own shop");
    assert.equal(await tryRead(OWNER, path), 200, "Super Admin");
    for (const who of ["shopa", "teama", "buyer1", null]) {
      const name = who || "signed out";
      assert.equal(await tryRead(who, path), 403, `${name} reads`);
      assert.equal(await tryRead(who, `shops/shopb/${coll}`), 403, `${name} lists`);
      assert.equal(await tryListEverywhere(who, coll), 403, `${name} lists every shop's`);
      assert.equal(await tryCreate(who, `shops/shopb/${coll}`, coll.match(/^(creditBook|counterPoints)$/) ? "9000000012" : "new1", { ...data, ...(data.phone === "9000000011" && !data.type ? { phone: "9000000012" } : {}) }), 403, `${name} adds`);
      assert.equal(await tryUpdate(who, path, change), 403, `${name} changes`);
      assert.equal(await tryDelete(who, path), 403, `${name} deletes`);
    }
  });
}

test("another shop or a buyer cannot change a shop's details, plan or products", async () => {
  for (const who of ["shopa", "teama", "buyer1", null]) {
    assert.equal(await tryUpdate(who, "shops/shopb", { shopName: "Mine" }), 403);
    assert.equal(await tryUpdate(who, "shops/shopb/products/rice", { price: "1" }), 403);
  }
  for (const change of [{ status: "approved" }, { perms: FULL }, { role: "Full Pack" }, { planPaidUntil: "2099-01-01" }])
    assert.equal(await tryUpdate("shopb", "shops/shopb", { ...change, adminNote: "x" }), 403, "a shop changes its own plan or approval");
});

test("orders: seen by the buyer, the shop and the Super Admin only", async () => {
  assert.equal(await placeOrder("buyer1", "o1", orderOf("buyer1", "shopb")), 200);
  for (const who of ["buyer1", "shopb", OWNER]) assert.equal(await tryRead(who, "orders/o1"), 200);
  for (const who of ["buyer2", "shopa", "teama", null]) {
    assert.equal(await tryRead(who, "orders/o1"), 403);
    assert.equal(await tryUpdate(who, "orders/o1", { status: "Cancelled" }), 403);
  }
  assert.equal(await placeOrder("buyer2", "o2", orderOf("buyer1", "shopb")), 403, "an order in another buyer's name");
  assert.equal(await tryUpdate("buyer1", "orders/o1", { total: 1 }), 403, "a buyer changes the total after ordering");
  assert.equal(await tryUpdate("shopb", "orders/o1", { total: 999 }), 403, "a shop changes the total");
});
