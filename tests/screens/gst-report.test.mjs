// Step A5 on the real screens: confirm the GST once, the month's GST, and the demo shop (COMMON_APP_PLAN.md).
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { closeAll, open } from "../setup/browser.mjs";
import { peek, seed } from "../setup/emulator.mjs";
import { makeShop, makeTeam } from "../setup/shops.mjs";

const A = "33AAAAA0000A1Z5";
const bill = (id, no, more) => seed(`shops/${id}/bills/B-0000${no}`, { billNo: no, createdAt: new Date().toISOString(), items: JSON.stringify([{ name: "Rice", unit: "", price: 105, qty: 1, gstRate: "5" }, { name: "Broom", unit: "", price: 70, qty: 1 }]), subtotal: 175, discount: 0, total: 175, payment: "cash", status: "paid", ...more });
before(async () => {
  await seed("settings/store", { shopName: "Kadai Veedhi", gstin: "", upiId: "", cashOnDelivery: true });
  await Promise.all([makeShop("old", { gstin: A }), makeShop("bad", { gstin: "33ABC" }), makeShop("plain"), makeShop("rep", { gstin: A, gstMode: "off" })]);
  await makeTeam("mgr", "old", ["settings", "settings:edit", "billing"]);
  await bill("rep", 1, { gstMode: "regular", shopGstin: A });
  await bill("rep", 2, { gstMode: "off", shopGstin: "" });
});
after(closeAll);
const home = async (user, more) => {
  const p = await open("/shop", { user, ...more });
  await p.until("!!document.getElementById('shop-dashboard')");
  return p;
};
const textOf = (p, id) => p.run(`document.getElementById(${JSON.stringify(id)}).innerText`);

test("an older GSTIN shop is asked once, in Tamil on a phone too", async () => {
  const p = await home("old", { lang: "ta", width: 390 });
  await p.tap("gst-notice");
  await p.until("!!document.getElementById('gst-confirm')");
  assert.equal((await textOf(p, "gst-confirm")).replace(/GSTIN|GST/g, "").match(/[A-Za-z]{3,}/g), null);
  await p.tap("gst-confirm-yes");
  await p.until("!document.getElementById('gst-confirm')");
  const s = await peek("shops/old");
  assert.deepEqual([s.gstMode, s.gstin], ["regular", A]);
  const again = await home("old");
  assert.ok(!(await again.has("gst-notice")));
  assert.deepEqual(p.errors, []);
});

test("not asked: a team member, a shop without GST; a wrong old GSTIN cannot be confirmed", async () => {
  await seed("shops/old", { ...(await peek("shops/old")), gstMode: "" });
  for (const who of ["mgr", "plain"]) assert.ok(!(await (await home(who)).has("gst-notice")), who);
  const p = await home("bad");
  await p.tap("gst-notice");
  await p.until("!!document.getElementById('gst-confirm-bad')");
  assert.ok(!(await p.has("gst-confirm-yes")));
  assert.ok((await p.has("gst-change")) && (await p.has("gst-off")));
});

test("Expenses & profit: GST of the bills made with GST, although it is off now; the file for the CA", async () => {
  const p = await home("rep");
  if (!(await p.has("menu-profit"))) await p.tap("menu-group-g-reports");
  await p.tap("menu-profit");
  await p.until(`!!document.getElementById("profit-gst-${A}")`);
  const text = await textOf(p, `profit-gst-${A}`);
  assert.match(text, /GST 5% · Taxable ₹100[\s\S]*CGST ₹2\.50? · SGST ₹2\.50?[\s\S]*Total GST\s*₹5[\s\S]*no GST rate\s*₹70/);
  assert.match(await textOf(p, "g-off"), /^1 bills? \(₹175\)/);
  assert.match(await textOf(p, "p-sales"), /350/, "the sales are all bills");
  await p.run(`URL.createObjectURL = (b) => { b.text().then((x) => (window.kvFile = x)); return "data:,"; }`);
  await p.tap("profit-xls");
  await p.until("!!window.kvFile");
  const rows = (await p.run("window.kvFile")).split("\r\n").map((l) => l.replaceAll('"', ""));
  assert.match(rows[0], /Shop GSTIN$/);
  const of = (re) => rows.filter((r) => re.test(r));
  assert.match(of(/GST summary.*GST 5%/)[0], new RegExp(`100\\.00,5\\.00,${A}$`));
  assert.match(of(/No GST rate/)[0], /70\.00/);
  assert.deepEqual(of(/^Counter bill/).map((r) => r.split(",").slice(-3)).sort(), [["", "", ""], ["100.00", "5.00", A]]);
  assert.deepEqual(p.errors, []);
});

test("the demo shop has GST on and is not asked", async () => {
  const p = await open("/shop-demo", {});
  await p.until("!!document.getElementById('demo-start')");
  await new Promise((r) => setTimeout(r, 1500)); // the page is drawn before it can be tapped
  await p.tap("demo-start");
  await p.until("!!document.getElementById('shop-dashboard')");
  assert.ok(!(await p.has("gst-notice")));
  if (!(await p.has("menu-shop"))) await p.tap("menu-group-g-settings");
  await p.tap("menu-shop");
  await p.until("!!document.getElementById('gst-off')");
  await p.tap("gst-off");
  await p.until(/GST is OFF/);
  assert.deepEqual(p.errors, []);
});
