// On the real screens: saving a price, a switch or an Excel list never puts an old stock count back.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { closeAll, open } from "../setup/browser.mjs";
import { OWNER, peek, seed } from "../setup/emulator.mjs";
import { makeShop } from "../setup/shops.mjs";

const RICE = "shops/s/products/rice";
const KV = "adminProducts/zz1";
before(async () => {
  await seed("settings/store", { shopName: "Kadai Veedhi", gstin: "", upiId: "", cashOnDelivery: true });
  await makeShop("s");
  await seed(KV, { name: "Zebra Rice", nameTa: "", price: "77", mrp: "", unit: "1 kg", category: "Grains", emoji: "🛒", stock: 12, hidden: false });
});
after(closeAll);
/** A sale on another phone while this screen is open. */
const sold = async (path, field, left) => seed(path, { ...(await peek(path)), [field]: left });
const wait = async (path, ok) => {
  for (let i = 0; i < 60; i++) {
    const d = await peek(path);
    if (ok(d)) return d;
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.fail(`not saved: ${JSON.stringify(await peek(path))}`);
};
const button = (p, re) => p.run(`[...document.querySelectorAll("[tabindex='0']")].filter((e) => ${re}.test(e.innerText?.trim())).pop().click()`);

test("My products: price, In stock switch, Excel list, and a typed stock number", async () => {
  const p = await open("/shop", { user: "s" });
  await p.until("!!document.getElementById('shop-dashboard')");
  if (!(await p.has("menu-products"))) await p.tap("menu-group-g-products");
  await p.tap("menu-products");
  await p.until("!!document.getElementById('more-rice')");

  await sold(RICE, "stockQty", 6);
  await p.type('input[value="60"]', "64");
  await p.tap("save-rice");
  let x = await wait(RICE, (d) => d.price === "64");
  assert.equal(x.stockQty, 6, "price");
  await p.until(/Stock: 6/);
  await p.until("!document.getElementById('save-rice')");

  await sold(RICE, "stockQty", 5);
  await p.run(`document.querySelector("input[type=checkbox]").click()`); // the first product's In stock switch
  x = await wait(RICE, (d) => d.inStock === false);
  assert.equal(x.stockQty, 5, "switch");
  await p.until(/Stock: 5/);

  await sold(RICE, "stockQty", 4);
  await p.tap("prod-import");
  await p.run(`(() => { const e = document.getElementById("imp-paste"); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(e, "Name,Unit,Price,Stock\\nPonni Rice,per kg,70,\\nSoap,1 piece,36,8"); e.dispatchEvent(new Event("input", { bubbles: true })); })()`);
  await p.until("!!document.getElementById('imp-save')");
  await p.tap("imp-save");
  x = await wait(RICE, (d) => d.price === "70");
  assert.equal(x.stockQty, 4, "Excel list without a stock number");
  assert.equal((await wait("shops/s/products/soap", (d) => d.price === "36")).stockQty, 8, "Excel list with a stock number");

  await p.tap("prod-mine");
  await p.tap("more-rice");
  await p.type("#stock-rice", "30");
  await p.tap("save-rice");
  x = await wait(RICE, (d) => d.stockQty === 30);
  assert.equal(x.price, "70");
  assert.deepEqual(p.errors, []);
});

const admin = async (menu) => {
  const p = await open("/admin", { admin: OWNER });
  await p.until("!!document.getElementById('app-sidebar')");
  if (!(await p.has(`menu-${menu}`))) await p.run(`[...document.querySelectorAll("[id^=menu-group-]")].forEach((e) => e.click())`);
  await p.tap(`menu-${menu}`);
  return p;
};

test("Admin -> All prices: the price is saved, the stock only when it was typed", async () => {
  const p = await admin("prices");
  await p.tap("prices-all");
  await p.until(/Showing: to check/);
  await button(p, /Showing: to check/);
  await p.type('input[placeholder^="Search product (English"]', "Zebra");
  await p.until(`!!document.querySelector('input[value="77"]')`);
  await sold(KV, "stock", 9);
  await p.type('input[value="77"]', "78");
  await button(p, /Save 1 change/);
  let x = await wait(KV, (d) => d.price === "78");
  assert.equal(x.stock, 9);
  await p.until(`!!document.querySelector('input[value="9"]')`);
  await p.type('input[value="9"]', "40");
  await button(p, /Save 1 change/);
  x = await wait(KV, (d) => d.stock === 40);
  assert.equal(x.price, "78");
  assert.deepEqual(p.errors, []);
});

test("Admin -> Products -> Edit: the same", async () => {
  await seed(KV, { ...(await peek(KV)), price: "78", stock: 40 });
  const p = await admin("products");
  await p.until(/Products/);
  await p.type('input[placeholder*="earch"]:not(#menu-search)', "Zebra");
  await p.tapText("Zebra Rice");
  await p.tapText("✏️ Edit Product");
  await sold(KV, "stock", 35);
  await p.type('input[value="78"]', "79");
  await p.tapText("💾 Save changes");
  const x = await wait(KV, (d) => d.price === "79");
  assert.equal(x.stock, 35);
  await p.tapText("✏️ Edit Product");
  await p.type('input[value="40"]', "50"); // the number this screen still shows
  await p.tapText("💾 Save changes");
  assert.equal((await wait(KV, (d) => d.stock === 50)).price, "79");
  assert.deepEqual(p.errors, []);
});
