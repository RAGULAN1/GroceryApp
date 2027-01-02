// Step A3: products with no GST rate, the sample bill and the rate check of an order (COMMON_APP_PLAN.md).
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { billHtml, gstSummary } from "../../lib/billPrint.js";
import { saveBill } from "../../lib/bills.js";
import { hasRate } from "../../lib/gstMode.js";
import { sampleBill } from "../../lib/gstSample.js";
import { checkOrderGst } from "../../lib/orderCheck.js";
import { saveListing } from "../../lib/shops.js";
import { as, peek } from "../setup/emulator.mjs";
import { makeShop, makeTeam } from "../setup/shops.mjs";

const A = "33AAAAA0000A1Z5";
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 0.005, `${m || ""} ${a} should be ${b}`);
before(async () => {
  await makeShop("s1", { gstin: A });
  await makeTeam("biller", "s1", ["billing", "billing:add"]);
});

test("no rate is not 0%", () => {
  for (const x of ["0", 0, "5", "18"]) assert.equal(hasRate(x), true, String(x));
  for (const x of ["", " ", null, undefined, "abc"]) assert.equal(hasRate(x), false, String(x));
});

test("one bill with 5%, 0% and no-rate items: same total, and CGST + SGST is right with a discount", async () => {
  const lines = [
    { name: "Rice", unit: "", price: "105", qty: 2, gstRate: "5", hsn: "1006" },
    { name: "Salt", unit: "", price: "20", qty: 1, gstRate: "0", hsn: "2501" },
    { name: "Broom", unit: "", price: "70", qty: 1 },
  ];
  const bill = await as("s1", () => saveBill("s1", { lines, discount: 30, payment: "cash", gstMode: "regular", shopGstin: A }));
  assert.deepEqual([bill.subtotal, bill.total], [300, 270]);
  const saved = JSON.parse((await peek(`shops/s1/bills/${bill.id}`)).items);
  assert.deepEqual(saved.map((i) => i.gstRate), ["5", "0", undefined], "no rate is not saved as 0");
  const g = gstSummary({ shop: { gstin: A }, items: bill.items, discount: 30 });
  assert.equal(g.length, 1);
  // rice 210 with its part of the discount (10%) = 189 = 180 + 4.50 + 4.50
  near(g[0].taxable, 180, "taxable");
  near(g[0].cgst, 4.5, "CGST");
  near(g[0].sgst, 4.5, "SGST");
});

test("giving a rate changes only the GST of the product, never the stock a bill just changed", async () => {
  const screen = { id: "rice", ...(await peek("shops/s1/products/rice")) }; // as My products showed it before the bill
  const rate = (who, old, more) => as(who, () => saveListing("s1", { ...old, ...more }, old));
  await as("s1", () => saveBill("s1", { lines: [{ name: "Ponni Rice", unit: "per kg", price: "60", qty: 3, listingId: "rice", tracked: true }], payment: "cash" }));
  const before = await peek("shops/s1/products/rice");
  assert.equal(before.stockQty, 7);
  const back = await rate("s1", screen, { gstRate: "0", hsn: "1006" });
  const { updatedAt, ...now } = await peek("shops/s1/products/rice");
  assert.deepEqual(now, { ...before, gstRate: "0" });
  assert.equal(back.gstRate, "0");
  await assert.rejects(rate("biller", screen, { gstRate: "18" }), "a billing person may not");
  await assert.rejects(rate("s1", { ...screen, id: "gone" }, { gstRate: "5" }), "a removed product does not come back");
  assert.equal(await peek("shops/s1/products/gone"), null);
});

test("sample bill: one product for each rate and one without; an example when no product is taxed", () => {
  const shop = { id: "s1", shopName: "Shop", gstin: "" };
  const p = (name, gstRate, more) => ({ name, price: "100", gstRate, ...more });
  const a = sampleBill(shop, A, [p("R5", "5"), p("R5b", "5"), p("R0", "0"), p("R18", "18"), p("None", ""), p("Hidden", "40", { active: false })]);
  assert.deepEqual(a.bill.items.map((i) => i.name), ["R18", "R5", "R0", "None"]);
  assert.deepEqual([a.example, a.noRate, a.bill.total], [false, "None", 400]);
  const html = billHtml(a.bill, "80");
  assert.ok(html.includes("Tax Invoice") && html.includes("SAMPLE") && html.includes(A));
  const b = sampleBill(shop, A, [p("None", ""), p("R0", "0")]);
  assert.equal(b.example, true);
  assert.ok(billHtml(b.bill, "80").includes("Tax Invoice"));
  assert.equal(sampleBill(shop, A, []).bill.items.length, 1);
});

test("an order whose GST rate is not the shop's own gives a note; a correct order gives none", () => {
  const list = [{ id: "rice", gstRate: "5" }, { id: "salt", gstRate: "0" }, { id: "soap", gstRate: "" }];
  const item = (id, gstRate) => ({ id: `s1~${id}`, name: id, shopId: "s1", qty: 1, price: "10", ...(gstRate === undefined ? {} : { gstRate }) });
  const go = (items, more) => checkOrderGst({ gstMode: "regular", items, ...more }, list).map((x) => [x.name, x.got, x.want]);
  assert.deepEqual(go([item("rice", "5"), item("salt", "0")]), []);
  assert.deepEqual(go([item("rice", "5.0")]), [], "the same number");
  assert.deepEqual(go([item("rice", "0")]), [["rice", "0", "5"]]);
  assert.deepEqual(go([item("salt")]), [["salt", "", "0"]], "no rate is not 0%");
  assert.deepEqual(go([item("soap")]), [["soap", "", ""]]);
  assert.deepEqual(go([item("removed", "18")]), [], "a product removed since cannot be compared");
  for (const gstMode of ["off", "", undefined]) assert.deepEqual(go([item("rice", "0")], { gstMode }), [], "only for a GST order");
  const combo = { id: "s1~combo_1", name: "Pack", shopId: "s1", qty: 1, price: "20", comboItems: [{ id: "rice", name: "rice", qty: 1, amount: 10, gstRate: "18" }, { id: "salt", name: "salt", qty: 1, amount: 10, gstRate: "0" }] };
  assert.deepEqual(go([combo]), [["rice", "18", "5"]], "inside a combo too");
});
