// Step A2 on the real screens: the "My shop has GST" box (COMMON_APP_PLAN.md).
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { closeAll, open } from "../setup/browser.mjs";
import { OWNER, peek, peekAll, seed } from "../setup/emulator.mjs";
import { makeShop, makeTeam } from "../setup/shops.mjs";

const A = "33AAAAA0000A1Z5";
before(async () => {
  await seed("settings/store", { shopName: "Kadai Veedhi", gstin: "", upiId: "", cashOnDelivery: true });
  await Promise.all([makeShop("new"), makeShop("has", { gstin: A }), makeShop("adm")]);
  await makeTeam("mgr", "has", ["settings", "settings:edit", "products", "products:edit"]);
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
const settings = (user, more) => go(user, "shop", "g-settings", more);
const textOf = (p, id) => p.run(`document.getElementById(${JSON.stringify(id)}).innerText`);

test("turn on, make a GST bill, turn off, make a bill without GST, turn on again", async () => {
  const p = await settings("new");
  await p.until("!!document.getElementById('gst-state')");
  assert.match(await textOf(p, "gst-state"), /OFF/);
  await p.tap("gst-on");
  await p.type("#gst-no", "33AAAAA0000");
  await p.tap("gst-save");
  await p.type("#gst-no", A.toLowerCase());
  await p.tap("gst-save");
  const no = await p.alerts();
  assert.match(no[0], /GSTIN is not correct/);
  assert.match(no[1], /Choose your GST type/);
  await p.tap("gst-type-composition");
  assert.ok(await p.has("gst-composition"));
  assert.ok(!(await p.has("gst-save")), "Composition cannot be turned on yet");
  await p.tap("gst-type-regular");
  await p.tap("gst-save");
  await p.until(/GST is ON/);
  assert.match((await p.alerts())[2], new RegExp(A), "asks first, with the number");
  // the other settings do not change it
  await p.type("#det-shopName", "New name");
  await p.tap("shop-save");
  await p.until("window.kvAlerts.length > 4");
  let s = await peek("shops/new");
  assert.deepEqual([s.shopName, s.gstMode, s.gstin], ["New name", "regular", A]);

  const bill = async () => {
    const b = await go("new", "billing", "g-billing");
    await b.type("#bill-search", "Ponni");
    await b.tap("tile-rice");
    await b.tap("bill-save");
    await b.until("!!document.getElementById('bill-done')");
    assert.deepEqual(b.errors, []);
  };
  await bill();
  await p.tap("gst-off");
  await p.until(/GST is OFF/);
  await bill();
  const bills = (await peekAll("shops/new/bills")).sort((x, y) => x.billNo - y.billNo);
  assert.deepEqual(bills.map((b) => [b.gstMode, b.shopGstin, b.total]), [["regular", A, 60], ["off", "", 60]], "the customer pays the same");

  await p.tap("gst-log");
  await p.until("!!document.getElementById('gst-log-list')");
  assert.match(await textOf(p, "gst-log-list"), /GST on .* → GST off .*Shop admin[\s\S]*GST off → GST on/);
  await p.tap("gst-on");
  assert.equal(await p.run(`document.getElementById("gst-no").value`), A, "the number was kept");
  await p.tap("gst-type-regular");
  await p.tap("gst-save");
  await p.until(/GST is ON/);
  assert.equal((await peek("shops/new/products/rice")).gstRate, "5");
  assert.deepEqual(p.errors, []);
});

test("rates show in My products only while GST is on; an old GSTIN shop is on", async () => {
  for (const [id, seen] of [["has", true], ["adm", false]]) {
    const p = await go(id, "products", "g-products");
    await p.tap("more-rice");
    await p.until("!!document.getElementById('stock-rice')");
    assert.equal(await p.has("gst-rice-5"), seen, id);
    assert.equal(await p.has("gst-fill"), seen);
  }
});

test("a team member sees the state but has no button; Tamil", async () => {
  const p = await settings("mgr", { lang: "ta" });
  await p.until("!!document.getElementById('gst-state')");
  assert.match(await textOf(p, "gst-state"), /இயங்குகிறது/);
  for (const id of ["gst-on", "gst-off", "gst-change", "gst-log"]) assert.ok(!(await p.has(id)), id);
  await p.tap("shop-save");
  await p.until("window.kvAlerts.length");
  assert.equal((await peek("shops/has")).gstin, A);
  const own = await settings("has", { lang: "ta", width: 390 });
  await own.tap("gst-change");
  const english = (await textOf(own, "gst-settings")).replace(/GSTIN|GST|Regular|Composition|33\w+/g, "").match(/[A-Za-z]{3,}/g);
  assert.equal(english, null, "all in Tamil");
});

test("Admin -> Shops -> Edit turns it on, and says Kadai Veedhi did it", async () => {
  const p = await open("/admin", { admin: OWNER });
  await p.until("!!document.getElementById('app-sidebar')");
  if (!(await p.has("menu-shops"))) await p.run(`[...document.querySelectorAll("[id^=menu-group-]")].forEach((e) => e.click())`);
  await p.tap("menu-shops");
  await p.until(/Shop adm/);
  await p.tapText("Shop adm");
  await p.tapText("✏️ Edit");
  await p.until("!!document.getElementById('edit-shop-adm')");
  await p.tap("gst-on");
  await p.type("#gst-no", A);
  await p.tap("gst-type-regular");
  await p.tap("gst-save");
  await p.until(/GST is ON/);
  await p.tap("edit-save");
  await p.until("!document.getElementById('edit-shop-adm')");
  const s = await peek("shops/adm");
  assert.deepEqual([s.gstMode, s.gstin], ["regular", A]);
  assert.equal((await peekAll("shops/adm/gstLog"))[0].by, "owner");
  assert.deepEqual(p.errors, []);
});
