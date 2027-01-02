// Step A3 on the real screens: products with no GST rate, the sample bill, and the warnings (COMMON_APP_PLAN.md).
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { closeAll, open } from "../setup/browser.mjs";
import { peek, peekAll, seed } from "../setup/emulator.mjs";
import { makeShop, orderOf } from "../setup/shops.mjs";

const A = "33AAAAA0000A1Z5";
before(async () => {
  await seed("settings/store", { shopName: "Kadai Veedhi", gstin: "", upiId: "", cashOnDelivery: true });
  await Promise.all([makeShop("g", { gstin: A }), makeShop("bill", { gstin: A }), makeShop("off"), makeShop("o", { gstin: A })]);
  for (const id of ["g", "bill"]) {
    await seed(`shops/${id}/products/salt`, { productId: "", name: "Salt", nameTa: "உப்பு", unit: "1 kg", price: "20", category: "Sugar, Salt & Jaggery", gstRate: "0", hsn: "2501", inStock: true, active: true, stockQty: 50 });
    await seed(`shops/${id}/products/broom`, { productId: "", name: "Broom", nameTa: "துடைப்பம்", unit: "1 piece", price: "70", category: "Brooms", inStock: true, active: true, stockQty: 9 });
  }
  await seed("shops/g/products/old", { productId: "", name: "Hidden thing", unit: "1", price: "5", category: "Brooms", inStock: true, active: false, stockQty: null });
});
after(closeAll);

const go = async (user, menu, group, more) => {
  const p = await open("/shop", { user, ...more });
  await p.until("!!document.getElementById('shop-dashboard')");
  if (await p.has("menu-open")) await p.tap("menu-open"); // phone
  if (!(await p.has(`menu-${menu}`))) await p.tap(`menu-group-${group}`);
  await p.tap(`menu-${menu}`);
  return p;
};
const textOf = (p, id) => p.run(`document.getElementById(${JSON.stringify(id)}).innerText`);
const addLine = async (p, name, id) => {
  await p.type("#bill-search", name);
  await p.tap(`tile-${id}`);
};

test("My products: the list of products with no rate; pick one, fill the rest, and the stock stays", async () => {
  const p = await go("g", "products", "g-products");
  await p.until("!!document.getElementById('gst-fill')");
  assert.match(await textOf(p, "gst-fill"), /^🧾 2 products have no GST rate/, "soap and broom; not salt (0%), not the hidden one");
  await p.tap("gst-none-show");
  assert.ok((await p.has("gst-none-broom")) && (await p.has("gst-none-soap")) && !(await p.has("gst-none-salt")));
  await seed("shops/g/products/broom", { ...(await peek("shops/g/products/broom")), stockQty: 4 }); // sold meanwhile on another phone
  await p.tap("gst-pick-broom-18");
  await p.until("!document.getElementById('gst-none-broom')");
  let x = await peek("shops/g/products/broom");
  assert.deepEqual([x.gstRate, x.stockQty, x.price], ["18", 4, "70"]);
  assert.ok(!(await p.has("save-broom")), "the product row shows the new values too");
  await p.tap("gst-fill-btn");
  await p.until("!document.getElementById('gst-fill')");
  x = await peek("shops/g/products/soap");
  assert.deepEqual([x.gstRate, x.hsn], ["5", "3401"]);
  assert.deepEqual(p.errors, []);
});

test("billing: 5%, 0% and no-rate items on one bill; the warning shows and the total is unchanged", async () => {
  const p = await go("bill", "billing", "g-billing");
  await addLine(p, "Ponni", "rice");
  await addLine(p, "Salt", "salt");
  assert.ok(!(await p.has("bill-no-gst")), "0% is a rate");
  await addLine(p, "Broom", "broom");
  assert.match(await textOf(p, "bill-no-gst"), /^⚠️ Items with no GST rate: 1\..*My products/);
  assert.ok((await p.has("no-gst-broom")) && !(await p.has("no-gst-salt")));
  // a typed item: its rate can be chosen on the bill
  await p.type("#extra-name", "Bag");
  await p.type("#extra-price", "10");
  await p.tap("extra-add");
  assert.match(await textOf(p, "bill-no-gst"), /rate: 2\./);
  await p.tap("line-gst-18");
  assert.match(await textOf(p, "bill-no-gst"), /rate: 1\./);
  assert.match(await textOf(p, "bill-total"), /160/);
  await p.tap("bill-save");
  await p.until("!!document.getElementById('bill-done')");
  const [b] = await peekAll("shops/bill/bills");
  assert.equal(b.total, 160);
  assert.deepEqual(JSON.parse(b.items).map((i) => [i.name, i.gstRate]), [["Ponni Rice", "5"], ["Salt", "0"], ["Broom", undefined], ["Bag", "18"]]);
  assert.deepEqual(p.errors, []);
});

test("a shop without GST sees none of this", async () => {
  const p = await go("off", "billing", "g-billing");
  await addLine(p, "Soap", "soap");
  await p.type("#extra-name", "Bag");
  await p.type("#extra-price", "10");
  await p.tap("extra-add");
  for (const id of ["bill-no-gst", "no-gst-soap", "line-gst-18"]) assert.ok(!(await p.has(id)), id);
});

test("sample bill: before turning on and while on; nothing is saved", async () => {
  const p = await go("off", "shop", "g-settings", { lang: "ta", width: 390 });
  await p.tap("gst-on");
  await p.type("#gst-no", A);
  assert.ok(!(await p.has("gst-sample-btn")), "only after the type is chosen");
  await p.tap("gst-type-regular");
  await p.tap("gst-sample-btn");
  await p.until("!!document.getElementById('gst-sample')");
  const paper = await p.run(`document.querySelector("#gst-sample iframe").srcdoc`);
  assert.ok(paper.includes("Tax Invoice SAMPLE") && paper.includes(A) && paper.includes("Ponni Rice"));
  assert.equal((await textOf(p, "gst-sample")).replace(/GST|Soap/g, "").match(/[A-Za-z]{3,}/g), null, "the words around it are Tamil");
  assert.equal((await peek("shops/off")).gstMode, undefined);
  assert.equal((await peekAll("shops/off/bills")).length, 0);
  await p.tap("gst-cancel");
  assert.ok(!(await p.has("gst-sample")));
  assert.deepEqual(p.errors, []);
});

test("Orders: a different GST rate in an order gives a warning, a correct order does not", async () => {
  const items = (gstRate) => JSON.stringify([{ id: "o~rice", name: "Ponni Rice", unit: "per kg", price: "60", qty: 2, shopId: "o", gstRate, hsn: "1006" }]);
  const order = (gstRate) => orderOf("b1", "o", { gstMode: "regular", shopGstin: A, items: items(gstRate) });
  await seed("orders/good1", order("5"));
  await seed("orders/wrong1", order("0"));
  const p = await go("o", "orders", "g-orders");
  await p.until("!!document.getElementById('shop-price-ok-good1')");
  assert.match(await textOf(p, "shop-gst-warn-wrong1"), /Ponni Rice: 0% \(your rate now: 5%\)/);
  assert.ok(!(await p.has("shop-gst-warn-good1")));
  assert.deepEqual(p.errors, []);
});
