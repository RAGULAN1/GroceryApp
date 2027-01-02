// Step B1 on the real screens: Admin -> Master -> Shop types, and the Bin.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { closeAll, open } from "../setup/browser.mjs";
import { OWNER, peek, peekAll, seed } from "../setup/emulator.mjs";
import { makeShop } from "../setup/shops.mjs";

before(async () => {
  await seed("settings/store", { shopName: "Kadai Veedhi", gstin: "", upiId: "", cashOnDelivery: true });
  await makeShop("s");
});
after(closeAll);

const menu = async (p, key) => {
  await p.until("!!document.getElementById('app-sidebar')");
  if (!(await p.has(`menu-${key}`))) await p.run(`[...document.querySelectorAll("[id^=menu-group-]")].forEach((e) => e.click())`);
  await p.tap(`menu-${key}`);
};

test("the owner adds, edits, removes and restores; the Bin shows it too", async () => {
  const p = await open("/admin", { admin: OWNER });
  await menu(p, "master-shoptype");
  await p.until(/Shop types \(4\)/);
  assert.ok(await p.has("shoptype-remove-st-hotel"));
  assert.ok(!(await p.has("shoptype-remove-st-grocery")), "Grocery stays");

  await p.type("#shoptype-name", "hotel");
  await p.tap("shoptype-save");
  assert.match((await p.alerts()).pop(), /already in the list/);
  await p.type("#shoptype-name", "Bakery");
  await p.type("#shoptype-name-ta", "பேக்கரி");
  await p.type("#shoptype-emoji", "🥐");
  await p.tap("shoptype-save");
  await p.until(/Added "Bakery"/);
  await p.until(/Shop types \(5\)/);
  const made = (await peekAll("masters")).find((m) => m.name === "Bakery");
  assert.deepEqual([made.kind, made.parent, made.nameTa, made.emoji, made.active], ["shoptype", "other", "பேக்கரி", "🥐", true]);
  await p.until(/Works like Others/);

  await p.tap("shoptype-edit-st-hotel");
  assert.ok(!(await p.has("shoptype-like-hotel")), "works like: chosen once");
  await p.type("#shoptype-name", "Hotel and mess");
  await p.tap("shoptype-save");
  await p.until(/Saved "Hotel and mess"/);
  assert.equal((await peek("masters/st-hotel")).parent, "hotel");

  await p.tap(`shoptype-remove-${made.id}`);
  await p.until(/Removed "Bakery"/);
  await p.tap("shoptype-remove-st-electrical");
  await p.until(/Removed \(2\)/);
  await p.tap(`shoptype-restore-${made.id}`);
  await p.until(/"Bakery" is back/);
  await p.tap(`shoptype-remove-${made.id}`);
  await p.until(/Removed \(2\)/);

  await menu(p, "bin");
  await p.until(`!!document.getElementById("bin-row-m-${made.id}")`);
  assert.match(await p.text(), /Shop type/);
  assert.ok(await p.has(`bin-delete-m-${made.id}`));
  assert.ok(!(await p.has("bin-delete-m-st-electrical")), "a starting type is only restored");
  await p.tap("bin-restore-m-st-electrical");
  await p.until("!document.getElementById('bin-row-m-st-electrical')");
  assert.equal((await peek("masters/st-electrical")).active, true);
  await menu(p, "master-brand");
  await p.until("!!document.getElementById('master-panel')");
  await p.until(/Hotel and mess/); // the buttons to choose a type
  assert.equal(await p.run(`document.querySelectorAll("[id^=master-row-st-]").length`), 0, "not mixed with the other lists");
  assert.deepEqual(p.errors, []);
});

test("the list cannot load: the four types show, and nothing can be changed until it loads", async () => {
  const p = await open("/admin", { admin: OWNER });
  await p.until("!!document.getElementById('app-sidebar')");
  await p.run(`window.kvFetch = window.fetch; window.fetch = (u, o = {}) => /shoptype/.test(String(o.body || "")) ? Promise.resolve(new Response("{}", { status: 503 })) : window.kvFetch(u, o)`);
  await menu(p, "master-shoptype");
  await p.until("!!document.getElementById('shoptype-error')");
  await p.until(/Shop types \(4\)/);
  assert.ok(!(await p.has("shoptype-save")) && !(await p.has("shoptype-edit-st-hotel")));
  await p.run("window.fetch = window.kvFetch");
  await p.tap("shoptype-retry");
  await p.until("!!document.getElementById('shoptype-save')");
  assert.deepEqual(p.errors, []);
});

test("a shop and a buyer see no change", async () => {
  const p = await open("/shop", { user: "s" });
  await p.until("!!document.getElementById('shop-dashboard')");
  assert.doesNotMatch(await p.text(), /shop type/i);
  assert.deepEqual(p.errors, []);
});
