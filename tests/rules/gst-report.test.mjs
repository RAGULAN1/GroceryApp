// Step A5: the month's GST uses each bill's own details; an older GSTIN shop confirms once (COMMON_APP_PLAN.md).
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { fetchBills, saveBill, voidBill } from "../../lib/bills.js";
import { gstStamp, gstToConfirm } from "../../lib/gstMode.js";
import { gstMonth } from "../../lib/gstReport.js";
import { fetchGstLog, fetchMyShop, saveGst } from "../../lib/shops.js";
import { as, peek, seed } from "../setup/emulator.mjs";
import { makeShop } from "../setup/shops.mjs";

const A = "33AAAAA0000A1Z5";
const B = "33BBBBB1111B1Z6";
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 0.005, `${m || ""} ${a} should be ${b}`);
const RICE = { name: "Rice", price: "105", qty: 1, gstRate: "5" };
const SALT = { name: "Salt", price: "20", qty: 1, gstRate: "0" };
const BROOM = { name: "Broom", price: "75", qty: 1 };
const month = async (id) => gstMonth((await as(id, () => fetchBills(id, "2026-01-01"))).filter((b) => b.status !== "void"), await as(id, fetchMyShop));
before(() => Promise.all([makeShop("half", { gstin: A }), makeShop("two", { gstin: A }), makeShop("conf", { gstin: A }), makeShop("none")]));

test("GST off for half of the month: only the GST half is counted, also after the setting changes again", async () => {
  const make = async (lines, more) => as("half", async () => saveBill("half", { lines, payment: "cash", ...gstStamp(await fetchMyShop()), ...more }));
  await make([RICE, SALT, BROOM], { discount: 20 });
  const gone = await make([RICE]);
  await as("half", () => voidBill("half", gone));
  await as("half", () => saveGst("half", { gstMode: "off", gstin: A }));
  await make([RICE]);
  await make([RICE, SALT]);
  const check = (m) => {
    assert.equal(m.groups.length, 1);
    const [g] = m.groups;
    assert.deepEqual([g.gstin, g.bills, g.rows.length, m.off.bills, m.off.total], [A, 1, 1, 2, 230]);
    near(g.rows[0].taxable, 90, "105 less 10% discount = 94.50 = 90 + 4.50");
    near(m.gst, 4.5, "GST");
    near(g.zero, 18, "0% items");
    near(g.noRate, 67.5, "items with no rate, never mixed with 0%");
    near(g.rows[0].taxable + g.gst + g.zero + g.noRate, 180, "everything together = the bill");
  };
  check(await month("half"));
  await as("half", () => saveGst("half", { gstMode: "regular", gstin: A }));
  check(await month("half"));
});

test("a new GSTIN in the middle of the month: one part for each number", async () => {
  const make = async () => as("two", async () => saveBill("two", { lines: [RICE], payment: "cash", ...gstStamp(await fetchMyShop()) }));
  // from before step A1: no GST details on the bill
  await seed("shops/two/bills/B-00000", { billNo: 0, createdAt: "2026-12-20T05:30:00.000Z", items: JSON.stringify([RICE]), subtotal: 105, discount: 0, total: 105, payment: "cash", status: "paid" });
  await make();
  await as("two", () => saveGst("two", { gstMode: "regular", gstin: B }));
  await make();
  const m = await month("two");
  assert.deepEqual(m.groups.map((g) => [g.gstin, g.bills]).sort(), [[A, 2], [B, 1]]);
  near(m.gst, 15);
});

test("a shop that never had GST has no GST part", async () => {
  await as("none", () => saveBill("none", { lines: [RICE], payment: "cash", gstMode: "off", shopGstin: "" }));
  const m = await month("none");
  assert.deepEqual([m.groups.length, m.gst, m.off.bills], [0, 0, 1]);
});

test("confirm: asked only for a GSTIN from before the button, saved once, and it is in the log", async () => {
  assert.equal(gstToConfirm(await peek("shops/conf")), true);
  assert.equal(gstToConfirm(await peek("shops/none")), false);
  await as("conf", () => saveGst("conf", { gstMode: "regular", gstin: A }));
  const s = await peek("shops/conf");
  assert.equal(gstToConfirm(s), false);
  assert.deepEqual([s.gstMode, s.gstin, s.legacyGstin], ["regular", A, undefined]);
  assert.deepEqual((await as("conf", () => fetchGstLog("conf"))).map((x) => [x.oldMode, x.newMode, x.oldGstin, x.newGstin]), [["regular", "regular", A, A]]);
  await assert.rejects(as("conf", () => saveGst("conf", { gstMode: "regular", gstin: A })), "a second time there is nothing to save");
});
