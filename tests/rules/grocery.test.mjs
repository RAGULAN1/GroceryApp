// A grocery shop can bill, sell and deliver as it does today. Uses the app's own functions.
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { fetchBills, saveBill, voidBill } from "../../lib/bills.js";
import { acceptShopOrder } from "../../lib/orderStock.js";
import { setDeliveryStatus } from "../../lib/riders.js";
import { loadCreditBook, loadCreditEntries } from "../../lib/shopBooks.js";
import { fetchListings, fetchMyShop, fetchShopOrders, saveListing, updateMyShop, updateShopOrder } from "../../lib/shops.js";
import { as, peek, seed, tryCommit, tryUpdate } from "../setup/emulator.mjs";
import { BILLING_PACK, makeShop, makeTeam, orderOf, placeOrder } from "../setup/shops.mjs";

const rice = (qty) => ({ listingId: "rice", name: "Ponni Rice", unit: "per kg", price: "60", qty, tracked: true, gstRate: "5", hsn: "1006" });
const soap = (qty) => ({ listingId: "soap", name: "Soap", unit: "1 piece", price: "35", qty });
const steps = async (shop, id, list) => {
  for (const status of list) await as(shop, async () => updateShopOrder((await fetchShopOrders(shop)).find((o) => o.id === id).path, { status }));
};

before(async () => {
  for (const id of ["bill", "sell", "stock", "credit", "deliver", "team"]) await makeShop(id);
  await makeShop("pack", { perms: BILLING_PACK, role: "Billing Pack" });
  await makeShop("closed", { open: false });
  await makeShop("waiting", { status: "pending" });
  await seed("staff/rider1", { active: true, name: "Rider", perms: ["delivery", "r-pickup", "r-deliver", "r-cash"] });
});

test("counter bill: numbered, totals right, can be cancelled but not changed", async () => {
  const bill = await as("bill", () => saveBill("bill", { lines: [rice(2), soap(1)], discount: 5, payment: "cash", cashGiven: 200 }));
  assert.deepEqual([bill.id, bill.subtotal, bill.total], ["B-00001", 155, 150]);
  const second = await as("bill", () => saveBill("bill", { lines: [soap(1)], payment: "upi" }));
  assert.equal(second.id, "B-00002");
  assert.equal(await tryUpdate("bill", "shops/bill/bills/B-00001", { total: 1 }), 403);
  await as("bill", () => voidBill("bill", bill));
  const list = await as("bill", () => fetchBills("bill", "2026-01-01T00:00:00.000Z"));
  assert.deepEqual(list.map((b) => [b.id, b.status]).sort(), [["B-00001", "void"], ["B-00002", "paid"]]);
});

test("stock: a bill takes off counted items, also part of a kg; uncounted items stay uncounted", async () => {
  await as("stock", () => saveBill("stock", { lines: [rice(3), soap(2)], payment: "cash" }));
  assert.equal((await peek("shops/stock/products/rice")).stockQty, 7);
  await as("stock", () => saveBill("stock", { lines: [rice(0.75)], payment: "cash" }));
  assert.equal((await peek("shops/stock/products/rice")).stockQty, 6.25);
  assert.equal((await peek("shops/stock/products/soap")).stockQty, null);
});

test("shop: changes a product and its settings", async () => {
  await as("sell", async () => {
    assert.equal((await fetchMyShop()).id, "sell");
    const item = (await fetchListings("sell", { signedIn: true })).find((x) => x.id === "rice");
    await saveListing("sell", { ...item, price: "62" });
    await updateMyShop({ minOrder: "100", open: true });
  });
  assert.equal((await peek("shops/sell/products/rice")).price, "62");
  assert.equal((await peek("shops/sell")).minOrder, "100");
});

test("online order, the shop's own boy: placed, accepted, sent, delivered", async () => {
  assert.equal(await placeOrder("buyer1", "order1", orderOf("buyer1", "deliver")), 200);
  await as("deliver", async () => acceptShopOrder("deliver", (await fetchShopOrders("deliver")).find((o) => o.id === "order1")));
  await steps("deliver", "order1", ["Out for Delivery", "Delivered"]);
  assert.equal((await peek("orders/order1")).status, "Delivered");
  assert.equal((await peek("shops/deliver/products/rice")).stockQty, 8);
});

test("online order, Kadai Veedhi rider: picks up, delivers, collects cash", async () => {
  assert.equal(await placeOrder("buyer1", "order2", orderOf("buyer1", "deliver", { deliveryBy: "kadai" })), 200);
  await steps("deliver", "order2", ["Processing"]);
  await seed("orders/order2", { ...(await peek("orders/order2")), riderUid: "rider1" });
  const path = "projects/kadai-veedhi/databases/(default)/documents/orders/order2";
  await as("rider1", () => setDeliveryStatus(path, "Out for Delivery"));
  await as("rider1", () => setDeliveryStatus(path, "Delivered", 150, { type: "code", code: "1234" }));
  const o = await peek("orders/order2");
  assert.deepEqual([o.status, o.cashCollected], ["Delivered", 150]);
});

test("Tick & Pick order: placed, accepted, ready, collected", async () => {
  assert.equal(await placeOrder("buyer1", "pick1", orderOf("buyer1", "pack", { fulfilment: "pickup", deliveryFee: 0, total: 120, paymentMethod: "UPI (pay now)" })), 200);
  await steps("pack", "pick1", ["Processing", "Out for Delivery", "Delivered"]);
  assert.equal((await peek("orders/pick1")).status, "Delivered");
});

test("orders are refused: Billing Pack home delivery, closed shop, shop not approved", async () => {
  assert.equal(await placeOrder("buyer1", "no1", orderOf("buyer1", "pack")), 403);
  assert.equal(await placeOrder("buyer1", "no2", orderOf("buyer1", "closed")), 403);
  assert.equal(await placeOrder("buyer1", "no3", orderOf("buyer1", "waiting")), 403);
});

test("credit book on a page opened before step D1 (until its last part): bill, payment and cancelled bill still work", async () => {
  const phone = "9000000011";
  let i = 0;
  const old = async (type, amount, balance) => {
    const head = { phone, active: true, updatedAt: "", name: "Murugan", balance };
    const entry = { phone, type, amount, billId: "B-1", mode: "", note: "", at: new Date().toISOString(), by: "" };
    assert.equal(await tryCommit("credit", [{ update: "shops/credit/creditBook/" + phone, data: head }, { create: `shops/credit/creditEntries/lx${++i}`, data: entry }]), 200, type);
  };
  await old("credit", 500, 500);
  await old("credit", 120.5, 620.5);
  await old("payment", 200, 420.5);
  await old("void", 120.5, 300);
  await as("credit", async () => {
    assert.deepEqual((await loadCreditBook("credit")).map((c) => [c.name, c.balance]), [["Murugan", 300]]);
    assert.equal((await loadCreditEntries("credit", phone)).length, 4);
  });
});

test("shop team: a billing person bills, but cannot cancel a bill or change a price", async () => {
  await makeTeam("cashier", "team", ["billing", "billing:add", "sales"]);
  const bill = await as("cashier", () => saveBill("team", { lines: [rice(1)], payment: "cash" }));
  assert.equal(bill.id, "B-00001");
  assert.equal((await peek("shops/team/products/rice")).stockQty, 9);
  await assert.rejects(as("cashier", () => voidBill("team", bill)));
  assert.equal(await tryUpdate("cashier", "shops/team/products/rice", { price: "1" }), 403);
});
