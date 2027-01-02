// Step B2 on the real screens: sign-up, Admin add / edit, a type in use, and the shop's own settings.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { closeAll, open } from "../setup/browser.mjs";
import { OWNER, peek, peekAll, seed, tokenOf } from "../setup/emulator.mjs";
import { makeShop } from "../setup/shops.mjs";

before(async () => {
  await seed("settings/store", { shopName: "Kadai Veedhi", gstin: "", upiId: "", cashOnDelivery: true });
  await seed("masters/st-other-bak", { kind: "shoptype", name: "Bakery", nameTa: "பேக்கரி", emoji: "🥐", parent: "other", order: 50, active: true });
  await seed("masters/st-other-off", { kind: "shoptype", name: "Old type", nameTa: "", emoji: "🏪", parent: "other", order: 60, active: false });
  await makeShop("s");
  await makeShop("h", { shopType: "st-hotel" });
});
after(closeAll);

const shops = async (p) => {
  await p.until("!!document.getElementById('app-sidebar')");
  if (!(await p.has("menu-shops"))) await p.run(`[...document.querySelectorAll("[id^=menu-group-]")].forEach((e) => e.click())`);
  await p.tap("menu-shops");
  await p.until("!!document.getElementById('add-shop')");
};
const edit = async (p, id) => {
  await p.tap(`shop-name-${id}`);
  await p.tapText("✏️ Edit");
  await p.until(`!!document.getElementById('edit-shop-${id}')`);
};
const checked = (p) => p.run(`[...document.querySelectorAll("[id^=type-st-]")].filter((e) => e.getAttribute("aria-checked") === "true").map((e) => e.id).join()`);
/** Makes the login service answer as if this new login was made. */
const newLogin = (p, uid) =>
  p.run(`window.kvFetch = window.fetch; window.fetch = async (u, o = {}) => { if (!String(u.url || u).includes("identitytoolkit")) return window.kvFetch(u, o); const b = JSON.parse(o.body || "{}"); const t = ${JSON.stringify(tokenOf({ uid, email: "s9876511111@seller.kadaiveedhistore.com" }))}; return new Response(JSON.stringify({ idToken: t, refreshToken: t, localId: ${JSON.stringify(uid)}, email: b.email || "", expiresIn: "3600" })); }`);

test("a new shop must choose its type at sign-up, and the owner sees it before approving", async () => {
  const p = await open("/shop-login", {});
  await p.until(/New shop\? Sign up here/);
  await new Promise((r) => setTimeout(r, 1500)); // the ready-made page wakes up first
  await p.tapText("Sign Up");
  await p.until("!!document.getElementById('type-st-other-bak')");
  assert.ok(!(await p.has("type-st-other-off")), "a removed type is not offered");
  assert.match(await p.text(), /Hotel \/ ஹோட்டல்/);
  assert.equal(await checked(p), "", "nothing chosen for them");
  await newLogin(p, "newbie");
  await p.type("#su-shop", "Anbu Bakery");
  await p.type("#su-name", "Anbu");
  await p.type("#su-mobile", "9876511111");
  await p.type("#su-area", "Pallipalayam");
  await p.type("input[type=password]", "secret12");
  await p.tapText("Register my shop / கடையைப் பதிவு செய்");
  await p.until(/Please choose your shop type/);
  assert.equal(await peek("shops/newbie"), null);
  await p.tap("type-st-other-bak");
  await p.tapText("Register my shop / கடையைப் பதிவு செய்");
  await p.until(/Waiting for approval/);
  const s = await peek("shops/newbie");
  assert.deepEqual([s.shopType, s.status], ["st-other-bak", "pending"]);
  assert.deepEqual(p.errors, []);

  const a = await open("/admin", { admin: OWNER });
  await shops(a);
  await a.tap("shop-name-newbie");
  await a.until(/Bakery - check this before you approve/);
  await a.tapText("✅ Approve");
  await a.until(/Live/);
  assert.equal((await peek("shops/newbie")).shopType, "st-other-bak");
  assert.deepEqual(a.errors, []);
});

test("Admin: edit changes the type only when chosen, and a type in use is not removed", async () => {
  const p = await open("/admin", { admin: OWNER });
  await shops(p);
  await edit(p, "s");
  assert.equal(await checked(p), "type-st-grocery");
  await p.type("#edit-about", "Fresh");
  await p.tap("edit-save");
  await p.until("!document.getElementById('edit-shop-s')");
  let s = await peek("shops/s");
  assert.deepEqual([s.about, "shopType" in s], ["Fresh", false]);
  await p.tapText("✏️ Edit");
  await p.tap("type-st-electrical");
  await p.tap("edit-save");
  await p.until("!document.getElementById('edit-shop-s')");
  s = await peek("shops/s");
  assert.equal(s.shopType, "st-electrical");
  assert.match(await p.run("document.getElementById('shop-type-s').innerText"), /Electrical and plumbing/);

  await p.tap("menu-master-shoptype");
  await p.tap("shoptype-remove-st-hotel");
  await p.until("window.kvAlerts.length > 0");
  assert.match((await p.alerts()).pop(), /1 shop\(s\) have the type "Hotel": Shop h/);
  assert.equal(await peek("masters/st-hotel"), null, "nothing was changed");
  assert.deepEqual(p.errors, []);
});

test("Admin: add a shop with a type", async () => {
  const p = await open("/admin", { admin: OWNER });
  await shops(p);
  await p.tap("add-shop");
  assert.equal(await checked(p), "type-st-grocery");
  await newLogin(p, "added");
  await p.tap("type-st-hotel");
  for (const [k, v] of [["shopName", "Anna Mess"], ["ownerName", "Anna"], ["mobile", "9876522222"], ["address", "4 Bazaar Street"]]) await p.type(`#add-${k}`, v);
  await p.tap("add-area");
  await p.tapText("Perundurai");
  await p.tap("add-create");
  await p.until("!!document.getElementById('shop-created')");
  const s = (await peekAll("shops")).find((x) => x.shopName === "Anna Mess");
  assert.deepEqual([s.shopType, s.status], ["st-hotel", "approved"]);
  assert.deepEqual(p.errors, []);
});

test("the shop sees its type, in Tamil too, and cannot change it", async () => {
  for (const [user, lang, want] of [["h", "ta", /ஹோட்டல்/], ["h", "en", /Shop type: Hotel\. To change it/]]) {
    const p = await open("/shop", { user, lang });
    await p.until("!!document.getElementById('shop-dashboard')");
    if (!(await p.has("menu-shop"))) await p.run(`[...document.querySelectorAll("[id^=menu-group-]")].forEach((e) => e.click())`);
    await p.tap("menu-shop");
    await p.until("!!document.getElementById('det-type')");
    assert.match(await p.run("document.getElementById('det-type').innerText"), want);
    assert.ok(!(await p.has("type-st-hotel")));
    assert.deepEqual(p.errors, []);
  }
});
