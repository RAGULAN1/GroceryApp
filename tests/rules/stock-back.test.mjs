// Step S1: a cancelled order or bill puts the stock back once (COMMON_APP_PLAN.md).
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { offlineBills, saveBill, syncOfflineBills, voidBill } from "../../lib/bills.js";
import { kvSold } from "../../lib/kvStock.js";
import { acceptShopOrder, cancelShopOrder, countedOnly, giveStockBack, needsStockBack, takeStock } from "../../lib/orderStock.js";
import { fetchShopOrders, updateShopOrder } from "../../lib/shops.js";
import { OWNER, as, peek, seed, tryCreate, tryDelete, tryUpdate } from "../setup/emulator.mjs";
import { FULL, makeShop, makeTeam, orderOf, placeOrder } from "../setup/shops.mjs";

const rice = (qty) => ({ listingId: "rice", name: "Ponni Rice", unit: "per kg", price: "60", qty, tracked: true });
const soap = (qty) => ({ listingId: "soap", name: "Soap", unit: "1 piece", price: "35", qty });
const stock = async (shop, id = "rice") => (await peek(`shops/${shop}/products/${id}`))?.stockQty;
const order = async (shop, id, who = shop) => (await as(who, () => fetchShopOrders(shop))).find((o) => o.id === id);
/** The same inside as(...): that person is already logged in. */
const mine = async (shop, id) => (await fetchShopOrders(shop)).find((o) => o.id === id);
const both = (shop, qty) => JSON.stringify([{ id: `${shop}~rice`, name: "Ponni Rice", price: "60", qty, shopId: shop }, { id: `kv~${shop}~soap`, name: "Soap", price: "35", qty: 1, shopId: shop }]);

before(async () => {
  for (const id of ["sb", "so", "sp", "sr", "big"]) await makeShop(id);
  await makeTeam("so-man", "so", FULL);
  await makeTeam("big-man", "big", ["billing", "billing:add"]);
});

test("counter bill: 10 in stock, sell, cancel: back to 10; twice or from two phones: still 10", async () => {
  await as("sb", async () => {
    const bill = await saveBill("sb", { lines: [rice(3), rice(0.75), soap(1)], payment: "cash" });
    assert.deepEqual([await stock("sb"), await stock("sb", "soap")], [6.25, null]);
    assert.deepEqual(bill.items.map((i) => !!i.tracked), [true, true, false]);
    const r = await Promise.allSettled([voidBill("sb", bill), voidBill("sb", bill)]);
    assert.equal(r.filter((x) => x.status === "fulfilled").length, 1);
    await assert.rejects(voidBill("sb", bill));
  });
  assert.deepEqual([await stock("sb"), await stock("sb", "soap")], [10, null]);
});

test("bill: a product removed or no longer counted meanwhile is left alone, the bill is still saved", async () => {
  await seed("shops/sr/products/dal", { name: "Dal", price: "90", stockQty: 5 });
  await as("sr", async () => {
    const dal = { ...rice(1), listingId: "dal", name: "Dal" };
    const bill = await saveBill("sr", { lines: [rice(2), dal], payment: "cash" });
    assert.deepEqual([await stock("sr"), await stock("sr", "dal")], [8, 4]);
    await tryDelete(OWNER, "shops/sr/products/dal");
    await seed("shops/sr/products/rice", { ...(await peek("shops/sr/products/rice")), stockQty: null });
    await voidBill("sr", bill);
    assert.deepEqual([await stock("sr"), await peek("shops/sr/products/dal")], [null, null]);
    const again = await saveBill("sr", { lines: [rice(2), dal], payment: "cash" });
    assert.ok(again.items.every((i) => !i.tracked));
    assert.equal(await stock("sr"), null);
  });
});

test("a bill made without internet also gives its stock back", async () => {
  const kept = {};
  globalThis.localStorage = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => void (kept[k] = v) };
  const real = globalThis.fetch;
  await seed("shops/sb/products/rice", { ...(await peek("shops/sb/products/rice")), stockQty: 10 });
  await as("sb", async () => {
    globalThis.fetch = async () => { throw new TypeError("offline"); };
    await saveBill("sb", { lines: [rice(4)], payment: "cash" }).finally(() => (globalThis.fetch = real));
    assert.deepEqual([offlineBills("sb").length, await stock("sb")], [1, 10]);
    assert.equal(await syncOfflineBills("sb"), 1);
    assert.equal(await stock("sb"), 6);
    const saved = await peek("shops/sb/bills/B-00002");
    await voidBill("sb", { ...saved, id: "B-00002", items: JSON.parse(saved.items) });
    assert.equal(await stock("sb"), 10);
  });
  delete globalThis.localStorage;
});

test("a long bill by a billing person: 40 products in one save", async () => {
  await Promise.all(Array.from({ length: 40 }, (_, i) => seed(`shops/big/products/p${i}`, { name: `P${i}`, price: "10", stockQty: 5 })));
  const lines = Array.from({ length: 40 }, (_, i) => ({ listingId: `p${i}`, name: `P${i}`, unit: "1 piece", price: "10", qty: 1, tracked: true }));
  await as("big-man", () => saveBill("big", { lines, payment: "cash" }));
  assert.deepEqual([await stock("big", "p0"), await stock("big", "p39")], [4, 4]);
});

test("order: accept takes the stock once, also from two phones; cancel puts it back once", async () => {
  assert.equal(await placeOrder("buyer1", "o1", orderOf("buyer1", "so", { items: both("so", 3) })), 200);
  const o = await order("so", "o1");
  const r = await as("so", () => Promise.allSettled([acceptShopOrder("so", o), acceptShopOrder("so", o)]));
  assert.equal(r.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal(await stock("so"), 7);
  const a = await order("so", "o1");
  assert.deepEqual(JSON.parse(a.stockTaken).map((x) => [x.path, x.qty]), [["shops/so/products/rice", 3]], "soap is not counted");
  await as("so", () => assert.rejects(acceptShopOrder("so", o)), "later, from a phone that still shows it as new");
  const c = await as("so-man", () => Promise.allSettled([cancelShopOrder(a), cancelShopOrder(a)]));
  assert.equal(c.filter((x) => x.status === "fulfilled").length, 1);
  assert.deepEqual([await stock("so"), (await peek("orders/o1")).stockBack], [10, true]);
  await as("so", () => assert.rejects(cancelShopOrder(a)));
  assert.equal(await stock("so"), 10);
});

test("accepted on one phone while the other cancels it as new: the cancel is refused, so no stock is lost", async () => {
  await placeOrder("buyer1", "o9", orderOf("buyer1", "so"));
  const seen = await order("so", "o9");
  await as("so", async () => {
    await acceptShopOrder("so", seen);
    await assert.rejects(cancelShopOrder(seen));
    await cancelShopOrder(await mine("so", "o9"));
  });
  assert.equal(await stock("so"), 10);
});

test("order cancelled while it was still Placed changes no stock", async () => {
  await placeOrder("buyer1", "o2", orderOf("buyer1", "so"));
  await as("so", async () => cancelShopOrder(await mine("so", "o2")));
  assert.deepEqual([await stock("so"), (await peek("orders/o2")).status], [10, "Cancelled"]);
});

test("cancelled on an older open page: the button puts the stock back; an order accepted there is not guessed", async () => {
  await placeOrder("buyer1", "o3", orderOf("buyer1", "so"));
  await as("so", async () => {
    await acceptShopOrder("so", await mine("so", "o3"));
    await updateShopOrder((await mine("so", "o3")).path, { status: "Cancelled" }); // the older page
    const o = await mine("so", "o3");
    assert.deepEqual([needsStockBack(o), await stock("so")], [true, 8]);
    await cancelShopOrder(o);
    assert.deepEqual([needsStockBack(await mine("so", "o3")), await stock("so")], [false, 10]);
  });
  await placeOrder("buyer1", "o4", orderOf("buyer1", "so"));
  await as("so", async () => {
    await updateShopOrder((await mine("so", "o4")).path, { status: "Processing" });
    await cancelShopOrder(await mine("so", "o4"));
  });
  assert.equal(await stock("so"), 10);
});

test("rules: stock notes only at accept and once at cancel; a cancelled order or bill stays cancelled", async () => {
  const T = '[{"path":"shops/sp/products/rice","qty":999}]';
  assert.equal(await tryCreate("buyer1", "orders", "x1", orderOf("buyer1", "sp", { stockTaken: T })), 403, "a buyer cannot prepare it");
  await seed("orders/x2", orderOf("buyer1", "sp", { status: "Processing" }));
  assert.equal(await tryUpdate("sp", "orders/x2", { stockTaken: T }), 403);
  assert.equal(await tryUpdate("sp", "orders/x2", { status: "Cancelled", stockBack: true }), 403, "nothing was taken");
  await seed("orders/x3", orderOf("buyer1", "sp", { status: "Cancelled", stockTaken: T, stockBack: true }));
  for (const [who, change] of [["sp", { stockBack: false }], ["sp", { status: "Processing" }], ["sp", { status: "Placed" }], ["buyer1", { stockBack: false }], ["so", { stockBack: false }]]) assert.equal(await tryUpdate(who, "orders/x3", change), 403, JSON.stringify(change));
  await seed("orders/x4", orderOf("buyer1", "sp"));
  assert.equal(await tryUpdate("sp", "orders/x4", { status: "Delivered", stockTaken: T }), 403);
  await seed("shops/sp/bills/B-1", { billNo: 1, total: 60, payment: "cash", status: "void", items: "[]" });
  for (const who of ["sp", OWNER]) assert.equal(await tryUpdate(who, "shops/sp/bills/B-1", { status: "void", voidedAt: "x" }), 403);
});

test("Kadai Veedhi's own products: taken and put back by the owner; no stock number = not touched; staff without the tick are refused", async () => {
  await seed("adminProducts/atta", { name: "Atta", stock: 20 });
  await seed("adminProducts/base_d1", { name: "Dal", price: "90" });
  await seed("staff/packer", { active: true, name: "Packer", perms: ["orders", "orders:edit"] });
  const catalog = [{ id: "a_atta", adminPath: "projects/p/databases/(default)/documents/adminProducts/atta", name: "Atta" }, { id: "d1", adminPath: "projects/p/databases/(default)/documents/adminProducts/base_d1", name: "Dal" }];
  const list = kvSold([{ id: "a_atta", qty: 2 }, { id: "d1", qty: 1 }, { id: "a_atta__500 g", variant: "500 g", productId: "a_atta", qty: 1 }, { id: "combo_1", qty: 2, comboItems: [{ productId: "a_atta", qty: 3 }] }, { id: "s~rice", shopId: "s", qty: 5 }], catalog);
  await seed("orders/kv1", { ...orderOf("buyer1", "x"), status: "Placed" });
  const fields = (status) => ({ status: { stringValue: status } });
  const taken = await as(OWNER, () => takeStock("orders/kv1", fields("Processing"), list));
  assert.deepEqual(taken.map((x) => [x.path, x.qty]), [["adminProducts/atta", 8]]);
  assert.deepEqual([(await peek("adminProducts/atta")).stock, (await peek("adminProducts/base_d1")).stock], [12, undefined]);
  await assert.rejects(as("packer", () => giveStockBack("orders/kv1", fields("Cancelled"), taken)), (e) => e.status === 403);
  assert.equal((await peek("orders/kv1")).status, "Processing", "nothing is half saved");
  await as(OWNER, () => giveStockBack("orders/kv1", fields("Cancelled"), taken));
  assert.equal((await peek("adminProducts/atta")).stock, 20);
  assert.deepEqual(await as(OWNER, () => countedOnly([{ path: "adminProducts/none", qty: 1 }])), []);
});
