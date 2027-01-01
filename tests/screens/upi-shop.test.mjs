// Step 0.3, the shop's screens and Admin: no UPI choice without the shop's own UPI ID, and a clear message (COMMON_APP_PLAN.md).
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { closeAll, open } from "../setup/browser.mjs";
import { OWNER, peek, seed } from "../setup/emulator.mjs";
import { KV, NOTICE, buyer, makeAll } from "../setup/upi-shops.mjs";

before(makeAll);
after(closeAll);

// ---------- the shop's own screens ----------
const shopScreen = async (id, menu, more = {}) => {
  const p = await open("/shop", { user: id, ...more });
  await p.until("!!document.getElementById('shop-dashboard')");
  if (menu) {
    await p.run(`localStorage.length`);
    if (!(await p.has(`menu-${menu}`))) for (const g of ["g-billing", "g-settings", "g-stock"]) if (await p.has(`menu-group-${g}`)) await p.tap(`menu-group-${g}`);
    await p.tap(`menu-${menu}`);
  }
  return p;
};

test("9. counter billing: the UPI button only for a shop with its own UPI ID; an old UPI bill still shows", async () => {
  for (const [id, want] of [["good", true], ["none", false], ["bad", false]]) {
    const p = await shopScreen(id, "billing");
    await p.until("!!document.getElementById('extra-name')");
    await p.type("#extra-name", "Soap");
    await p.type("#extra-price", "35");
    await p.tap("extra-add");
    await p.until("!!document.getElementById('pay-cash')");
    assert.equal(await p.has("pay-upi"), want, id);
    for (const k of ["pay-cash", "pay-card", "pay-credit"]) assert.ok(await p.has(k), `${id} ${k}`);
    if (id === "none") await p.until(/UPI/); // the old bill in today's list keeps its "UPI"
  }
});

test("10. credit book: the reminder has the shop's own UPI ID or no UPI line; UPI payment only with an ID", async () => {
  for (const [id, upi] of [["good", "goodshop@okaxis"], ["none", ""], ["bad", ""]]) {
    const p = await shopScreen(id, "credit");
    await p.tap("credit-row-9000000011");
    await p.tap("credit-remind");
    const msg = decodeURIComponent((await p.opened()).join(" "));
    assert.match(msg, /500/);
    assert.equal(/UPI/.test(msg), !!upi, `${id}: ${msg}`);
    if (upi) assert.ok(msg.includes(upi));
    assert.ok(!msg.includes(KV));
    await p.tap("credit-pay");
    await p.until("!!document.getElementById('cf-mode-cash')");
    assert.equal(await p.has("cf-mode-upi"), !!upi, id);
  }
});

test("11. the shop's message shows with no ID or a wrong one, a wrong ID cannot be saved, a correct one removes it", async () => {
  const ok = await shopScreen("good");
  assert.ok(!(await ok.has("upi-notice")));
  const wrong = await shopScreen("bad");
  assert.ok((await wrong.text()).includes(NOTICE));

  const p = await shopScreen("fixme");
  await p.until(`document.getElementById("upi-notice")?.innerText.includes(${JSON.stringify(NOTICE)})`);
  await p.tap("upi-notice"); // opens Shop settings
  await p.type("#det-upi", "fixme@");
  await p.tap("shop-save");
  await p.until("window.kvAlerts.length");
  assert.match((await p.alerts()).join(" "), /UPI ID/);
  assert.equal((await peek("shops/fixme")).upiId, "");
  await p.type("#det-upi", "fixme@okaxis");
  await p.tap("shop-save");
  await p.until("window.kvAlerts.length > 1");
  assert.equal((await peek("shops/fixme")).upiId, "fixme@okaxis");
  await p.until("!document.getElementById('upi-notice')");
  await seed("shops/fixme", { ...(await peek("shops/fixme")), upiId: "" });
});

test("11a. a shop with an old wrong UPI ID can still save its other settings", async () => {
  const p = await shopScreen("bad", "shop");
  await p.type("#det-shopName", "Shop bad");
  await p.tap("shop-save");
  await p.until("window.kvAlerts.length");
  assert.deepEqual(await p.alerts(), ["Saved\n\nYour shop settings are saved."]);
});

test("QR poster: UPI QR and Tick & Pick only with a UPI ID", async () => {
  for (const [id, want] of [["good", true], ["none", false], ["pack", false], ["packok", true]]) {
    const p = await shopScreen(id, "poster");
    await p.until("!!document.getElementById('poster-qr')");
    await new Promise((r) => setTimeout(r, 400));
    await p.tap("poster-print");
    const html = (await p.opened()).join("");
    assert.match(html, /Scan &amp; order online|online/);
    assert.equal(/Tick &amp; Pick/.test(html), want, `${id} Tick & Pick`);
    assert.equal(/Pay by UPI/.test(html), want, `${id} UPI QR`);
    await p.tap("poster-wa");
    assert.equal(/Tick & Pick/.test(decodeURIComponent((await p.opened()).pop())), want, `${id} WhatsApp`);
  }
});

// ---------- Admin ----------
const adminShops = async () => {
  const p = await open("/admin", { admin: OWNER });
  await p.until("!!document.getElementById('app-sidebar')");
  if (!(await p.has("menu-shops"))) await p.tap("menu-group-g-users");
  await p.tap("menu-shops");
  await p.until("!!document.getElementById('utab-all')");
  return p;
};

test("12. Admin lists the live shops with no UPI ID or a wrong one, with a WhatsApp message", async () => {
  const p = await adminShops();
  await p.tap("utab-noupi");
  const ids = await p.run(`[...document.querySelectorAll("[id^=no-upi-send-]")].map((e) => e.id.slice(12)).sort()`);
  assert.deepEqual(ids, ["bad", "fixme", "none", "pack"]);
  const box = await p.run(`document.getElementById("no-upi").innerText`);
  for (const x of ["Shop none", "9876543210", "Billing Pack", "Full Pack"]) assert.ok(box.includes(x), x);
  assert.match(await p.run(`document.getElementById("utab-noupi").innerText`), /4/);
  await p.tap("no-upi-send-pack");
  const msg = decodeURIComponent((await p.opened()).join(" "));
  assert.match(msg, /phone=919876543210/);
  assert.ok(msg.includes(NOTICE));
  assert.match(msg, /[஀-௿]/);
});

test("12a. Admin cannot save a wrong UPI ID for a shop", async () => {
  const p = await adminShops();
  await p.tap("utab-noupi");
  await p.run(`[...document.querySelectorAll("div")].filter((e) => e.innerText?.trim() === "Shop fixme").pop().click()`);
  await p.tapText("✏️ Edit");
  await p.type("#edit-upiId", "abc");
  await p.tap("edit-save");
  await p.until("window.kvAlerts.length");
  assert.match((await p.alerts()).join(" "), /UPI/);
  assert.equal((await peek("shops/fixme")).upiId, "");
});

// ---------- Tamil ----------
test("Tamil: the new texts are in Tamil", async () => {
  const p = await shopScreen("none", "", { lang: "ta" });
  await p.until("!!document.getElementById('upi-notice')");
  const note = await p.run(`document.getElementById("upi-notice").innerText`);
  assert.match(note, /[஀-௿]/);
  assert.ok(!note.includes("Add your UPI ID"));
  const s = await buyer("b-ta", [], "/shop?id=pack", { lang: "ta" });
  await s.until("!!document.getElementById('not-online')");
  const line = await s.run(`document.getElementById("not-online").innerText`);
  assert.match(line, /[஀-௿]/);
  assert.ok(!line.includes("This shop"));
  const list = await buyer("b-ta", [], "/shops", { lang: "ta" });
  await list.until("!!document.getElementById('shop-pack')");
  assert.ok(!(await list.run(`document.getElementById("shop-pack").innerText`)).includes("This shop"));
});
