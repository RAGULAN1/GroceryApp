// Step B3 on the real screens: "Biryani" is for hotels: not in the grocery home page, lists or forms.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { closeAll, open } from "../setup/browser.mjs";
import { OWNER, peek, peekAll, seed } from "../setup/emulator.mjs";
import { makeShop } from "../setup/shops.mjs";

const cat = (name, more = {}) => ({ kind: "category", name, nameTa: "", parent: "", emoji: "🍛", unitKind: "count", order: 900, active: true, ...more });
before(async () => {
  await seed("settings/store", { shopName: "Kadai Veedhi", gstin: "", upiId: "", cashOnDelivery: true });
  await seed("masters/c-grains", cat("Grains", { builtin: true, emoji: "🌾" }));
  await seed("masters/c-fish", cat("Dry fish"));
  await seed("masters/c-bir", cat("Biryani", { shopTypes: ["st-hotel"] }));
  await seed("masters/b-aachi", { kind: "brand", name: "Aachi", nameTa: "", parent: "", order: 1, active: true });
  await seed("masters/b-hot", { kind: "brand", name: "Hotelbrand", nameTa: "", parent: "", order: 2, active: true, shopTypes: ["st-hotel"] });
  await makeShop("gro");
  await makeShop("hot", { shopType: "st-hotel" });
});
after(closeAll);

const menu = async (p, key, ready = "app-sidebar") => {
  await p.until(`!!document.getElementById('${ready}')`);
  if (!(await p.has(`menu-${key}`))) await p.run(`[...document.querySelectorAll("[id^=menu-group-]")].forEach((e) => e.click())`);
  await p.tap(`menu-${key}`);
};
const sheet = async (p, id) => {
  await p.tap(id);
  await new Promise((r) => setTimeout(r, 500));
  const text = await p.run(`[...document.querySelectorAll("[role=dialog]")].map((e) => e.innerText).join("\\n")`);
  await p.run(`document.querySelector("[role=dialog] [tabindex='0']")?.click()`);
  return text;
};

test("a grocery shop's forms and lists have no Biryani; a hotel's have only its own", async () => {
  for (const [user, yes, no] of [["gro", ["Grains", "Dry fish"], ["Biryani"]], ["hot", ["Biryani"], ["Grains", "Dry fish"]]]) {
    const p = await open("/shop", { user });
    await menu(p, "products", "shop-dashboard");
    await p.tap("prod-own");
    await p.until("!!document.getElementById('own-brand')");
    await new Promise((r) => setTimeout(r, 500));
    const list = await sheet(p, "own-category");
    for (const x of yes) assert.match(list, new RegExp(x), `${user} form`);
    for (const x of no) assert.doesNotMatch(list, new RegExp(x), `${user} form`);
    const brands = await sheet(p, "own-brand");
    assert.equal(/Hotelbrand/.test(brands), user === "hot");
    assert.equal(/Aachi/.test(brands), user === "gro");

    await p.tap("prod-import");
    assert.equal(await p.has("imp-cat-Biryani"), user === "hot", `${user} Excel`);
    assert.equal(await p.has("imp-cat-Grains"), user === "gro", `${user} Excel`);

    await menu(p, "master", "import-box");
    await p.until("!!document.getElementById('master-panel')");
    assert.equal(await p.has("master-row-c-bir"), user === "hot", `${user} Master`);
    assert.equal(await p.has("master-row-c-fish"), user === "gro", `${user} Master`);
    assert.deepEqual(p.errors, []);
  }
});

test("a hotel adds a category: only for hotels, and never a name another type has", async () => {
  const p = await open("/shop", { user: "hot" });
  await p.until("!!document.getElementById('shop-dashboard')");
  if (!(await p.has("menu-master"))) await p.run(`[...document.querySelectorAll("[id^=menu-group-]")].forEach((e) => e.click())`);
  await p.tap("menu-master");
  await p.tap("master-add-new");
  await p.type("#master-name", "Dry fish");
  await p.type("#master-name-ta", "கருவாடு");
  await p.tap("master-save");
  await p.until("window.kvAlerts.length > 0");
  assert.match((await p.alerts()).pop(), /another shop type/);
  await p.type("#master-name", "Parotta");
  await p.type("#master-name-ta", "பரோட்டா");
  await p.tap("master-save");
  await p.until(/Added "Parotta"/);
  assert.deepEqual((await peekAll("masters")).find((m) => m.name === "Parotta").shopTypes, ["st-hotel"]);
  assert.deepEqual(p.errors, []);
});

test("Admin: choose the type's lists, add, share a category, and a grocery one is saved as before", async () => {
  const p = await open("/admin", { admin: OWNER });
  await menu(p, "master-category");
  await p.until("!!document.getElementById('master-row-c-fish')");
  assert.ok(!(await p.has("master-row-c-bir")));
  await p.tap("master-add-new");
  await p.type("#master-name", "Honey");
  await p.type("#master-name-ta", "தேன்");
  await p.tap("master-save");
  await p.until(/Added "Honey"/);
  assert.ok(!("shopTypes" in (await peekAll("masters")).find((m) => m.name === "Honey")));
  await p.tap("master-edit-c-grains");
  await p.tap("master-for-st-grocery"); // locked: nothing happens
  await p.tap("master-cancel");
  await p.tap("master-edit-c-fish");
  await p.tap("master-for-st-hotel");
  await p.tap("master-save");
  await p.until(/Saved "Dry fish"/);
  assert.deepEqual((await peek("masters/c-fish")).shopTypes, ["st-grocery", "st-hotel"]);
  await p.until(/For: Grocery, Hotel/);

  await p.tap("type-st-hotel");
  await p.until("!!document.getElementById('master-row-c-bir')");
  assert.ok((await p.has("master-row-c-fish")) && !(await p.has("master-row-c-grains")));
  assert.ok(!(await p.has("master-seed-more")), "the starter list is groceries");
  await p.tap("master-add-new");
  await p.type("#master-name", "Honey");
  await p.tap("master-save");
  await p.until("window.kvAlerts.length > 0");
  assert.match((await p.alerts()).pop(), /already in the list of Grocery/);
  await p.type("#master-name", "Tiffin");
  await p.type("#master-name-ta", "டிபன்");
  await p.tap("master-save");
  await p.until(/Added "Tiffin"/);
  assert.deepEqual((await peekAll("masters")).find((m) => m.name === "Tiffin").shopTypes, ["st-hotel"]);
  await seed("masters/c-fish", { ...(await peek("masters/c-fish")), shopTypes: ["st-grocery"] });
  assert.deepEqual(p.errors, []);
});

test("the grocery home page and product list do not show Biryani", async () => {
  // a grocery shop with an old product in a hotel category too: still no Biryani among the categories
  await seed("shops/gro/products/bir", { productId: "", name: "Biryani Mix", unit: "1 pack", price: "90", category: "Biryani", inStock: true, active: true });
  await seed("shops/gro/products/fish", { productId: "", name: "Nethili", unit: "100 g", price: "80", category: "Dry fish", inStock: true, active: true });
  const place = JSON.stringify({ district: "Namakkal", area: "Pallipalayam" });
  for (const path of ["/", "/products"]) {
    const p = await open(path, { user: "buyer", storage: { kv_location: place } });
    await p.until(path === "/" ? /Shop by category/ : /Dry fish|Where|district/i);
    await new Promise((r) => setTimeout(r, 1500));
    const names = await p.run(`[...document.querySelectorAll("div")].filter((e) => !e.children.length && /^(.{0,3} )?Biryani$/.test(e.innerText?.trim() || "")).length`);
    assert.equal(names, 0, path);
    if (path === "/products") assert.match(await p.text(), /Dry fish/);
    assert.deepEqual(p.errors, []);
  }
});
