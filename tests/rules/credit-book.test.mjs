// Step D1: the shop's credit book (COMMON_APP_PLAN.md). A change and its entry are saved together, once, by the right person.
// Until the last part of D1 (about a week after the website) the rules also accept the older open pages: see known-problems.
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { saveBill, voidBill } from "../../lib/bills.js";
import { addOldBalance, addPayment, balanceToCredit, loadCreditBook, loadCreditEntries } from "../../lib/shopBooks.js";
import { OWNER, as, peek, peekAll, seed, tryCommit } from "../setup/emulator.mjs";
import { FULL, makeShop, makeTeam, orderOf } from "../setup/shops.mjs";

const P = "9000000011";
const AT = "2027-01-02T10:00:00.000Z";
const rice = (qty) => ({ listingId: "rice", name: "Ponni Rice", unit: "per kg", price: "60", qty, tracked: true });
const book = (shop, phone = P) => peek(`shops/${shop}/creditBook/${phone}`);
const sell = (who, shop, qty = 1, phone = P, name = "Murugan") => as(who, () => saveBill(shop, { lines: [rice(qty)], payment: "credit", customerName: name, customerPhone: phone, credit: { admin: who === shop, by: who } }));
const open = (shop, more = {}, phone = P) => seed(`shops/${shop}/creditBook/${phone}`, { name: "Murugan", phone, balance: 500, active: true, updatedAt: "", ...more });

before(async () => {
  for (const id of ["cr", "cr2", "crt", "crv", "crx", "cro"]) await makeShop(id);
  for (const id of ["cr", "crt", "crv", "crx", "cro"]) await makeTeam(`${id}-man`, id, FULL);
});

test("the shop owner: first credit bill opens the book, payment, old balance, cancelled bill; the balance is the sum of the entries", async () => {
  const bill = await sell("cr", "cr", 2);
  assert.deepEqual([bill.id, bill.total], ["B-00001", 120]);
  await as("cr", async () => {
    await addPayment("cr", { phone: P, amount: 20.5, mode: "cash" });
    await addOldBalance("cr", { phone: P, name: "Murugan", amount: 300.1, note: "old book" });
    await voidBill("cr", bill);
    const rows = await loadCreditEntries("cr", P);
    const sum = rows.reduce((s, e) => s + (e.type === "credit" ? e.amount : -e.amount), 0);
    const [c] = await loadCreditBook("cr");
    assert.deepEqual([c.name, Math.round(c.balance * 100), rows.length], ["Murugan", Math.round(sum * 100), 4]);
    assert.equal(Math.round(c.balance * 100), 27960);
    await assert.rejects(voidBill("cr", bill), "cancelled once only");
  });
  assert.equal((await peek("shops/cr/bills/B-00001")).status, "void");
  assert.equal((await loadCount("cr")), 4);
});
const loadCount = async (shop) => (await peekAll(`shops/${shop}/creditEntries`)).length;

test("a billing person: credit bills on an open book within the limit, nothing else", async () => {
  await assert.rejects(sell("crt-man", "crt"), /owner/, "cannot open a book");
  assert.equal((await peekAll("shops/crt/bills")).length, 0, "and no bill is left behind");
  await open("crt");
  await sell("crt-man", "crt"); // an old customer with no limit
  assert.equal((await book("crt")).balance, 560);
  await open("crt", { limit: 600 });
  await sell("crt-man", "crt"); // 560
  await assert.rejects(sell("crt-man", "crt"), /limit/); // 620
  assert.equal((await book("crt")).balance, 560);
  await open("crt", { active: false });
  await assert.rejects(sell("crt-man", "crt"), /closed/);
  await assert.rejects(sell("crt", "crt"), /closed/, "a bill does not open a closed book again");
  assert.equal((await book("crt")).active, false);
  await open("crt");
  await assert.rejects(as("crt-man", () => addPayment("crt", { phone: P, amount: 10, mode: "cash" })));
  await assert.rejects(as("crt-man", () => addOldBalance("crt", { phone: P, name: "X", amount: 10 })));
  assert.equal((await book("crt")).balance, 500);
});

test("cancelling a credit bill: the shop owner only, and an older bill that was never in the book changes no balance", async () => {
  await open("crv");
  const bill = await sell("crv-man", "crv");
  await assert.rejects(as("crv-man", () => voidBill("crv", bill)));
  assert.deepEqual([(await book("crv")).balance, (await peek(`shops/crv/bills/${bill.id}`)).status], [560, "paid"]);
  await as("crv", () => voidBill("crv", bill));
  assert.equal((await book("crv")).balance, 500);
  // an older credit bill: its entry has a random ID
  const old = { ...(await peek(`shops/crv/bills/${bill.id}`)), status: "paid", items: [] };
  await seed("shops/crv/bills/B-00900", old);
  await seed("shops/crv/creditEntries/lx3k9a", { phone: P, type: "credit", amount: 60, billId: "B-00900", mode: "", note: "", at: AT, by: "" });
  await as("crv", () => voidBill("crv", { ...old, id: "B-00900" }));
  assert.equal((await book("crv")).balance, 440);
  await seed("shops/crv/bills/B-00901", old);
  await as("crv", () => voidBill("crv", { ...old, id: "B-00901" }));
  assert.deepEqual([(await book("crv")).balance, (await peek("shops/crv/bills/B-00901")).status], [440, "void"]);
});

test("rules: the balance changes by exactly the entry, with a real bill, once", async () => {
  await open("crx");
  await seed("shops/crx/bills/B-00500", { billNo: 500, total: 60, payment: "credit", customerPhone: P, status: "paid", items: "[]", createdAt: AT });
  const entry = (id, more) => ({ create: `shops/crx/creditEntries/${id}`, data: { phone: P, type: "credit", amount: 60, billId: "", mode: "", note: "", at: AT, by: "", ...more } });
  const bal = (id, balance, more = {}) => ({ update: `shops/crx/creditBook/${P}`, data: { balance, lastEntryId: id, updatedAt: AT, ...more } });
  const bill = (id, more = {}) => ({ create: `shops/crx/bills/${id}`, data: { billNo: 9, total: 60, payment: "credit", customerPhone: P, status: "paid", items: "[]", createdAt: AT, ...more } });
  const no = async (why, who, ...w) => assert.equal(await tryCommit(who, w), 403, why);
  for (const who of ["crx", "crx-man"]) {
    await no("another balance", who, bill("B-1"), entry("b_B-1", { billId: "B-1" }), bal("b_B-1", 400));
    await no("another amount than the bill", who, bill("B-1"), entry("b_B-1", { billId: "B-1", amount: 10 }), bal("b_B-1", 510));
    await no("no such bill", who, entry("b_B-1", { billId: "B-1" }), bal("b_B-1", 560));
    await no("a bill that was there before", who, entry("b_B-00500", { billId: "B-00500" }), bal("b_B-00500", 560));
    await no("a cash bill", who, bill("B-1", { payment: "cash" }), entry("b_B-1", { billId: "B-1" }), bal("b_B-1", 560));
    await no("someone else's bill", who, bill("B-1", { customerPhone: "9000000012" }), entry("b_B-1", { billId: "B-1" }), bal("b_B-1", 560));
    await no("the entry without the balance", who, bill("B-1"), entry("b_B-1", { billId: "B-1" }));
    await no("the limit is not changed here", who, bill("B-1"), entry("b_B-1", { billId: "B-1" }), bal("b_B-1", 560, { limit: 99999 }));
  }
  await no("a payment by a team member", "crx-man", entry("m_1", { type: "payment" }), bal("m_1", 440));
  await no("an old balance by a team member", "crx-man", entry("m_1"), bal("m_1", 560));
  for (const who of ["cr2", "buyer1", null]) await no(String(who), who, entry("m_1", { type: "payment" }), bal("m_1", 440));
  assert.equal(await tryCommit("crx", [entry("m_1", { type: "payment" }), bal("m_1", 440)]), 200);
  assert.equal(await tryCommit(OWNER, [entry("m_2", { type: "payment" }), bal("m_2", 380)]), 200);
  assert.equal(await tryCommit("crx-man", [bill("B-1"), entry("b_B-1", { billId: "B-1" }), bal("b_B-1", 440)]), 200);
  assert.notEqual(await tryCommit("crx", [entry("b_B-1", { billId: "B-1" }), bal("b_B-1", 500)]), 200, "never twice");
});

test("Tick & Pick rest not paid: the shop owner adds it to the credit book, once", async () => {
  const half = (more = {}) => orderOf("buyer1", "cro", { phone: P, fulfilment: "pickup", deliveryFee: 0, total: 201, paymentMethod: "UPI advance (half now)", advanceAmount: 101, paymentStatus: "advance", status: "Delivered", balanceStatus: "due", ...more });
  const put = async (id, more) => (await seed(`orders/${id}`, half(more)), { ...half(more), id });
  const credit = (who, o) => as(who, () => balanceToCredit("cro", o, who));
  await open("cro");
  const o1 = await put("or1");
  for (const who of ["cro-man", "cr2", "buyer1"]) await assert.rejects(credit(who, o1), who);
  await credit("cro", o1);
  assert.deepEqual([(await book("cro")).balance, (await peek("orders/or1")).balanceStatus, (await peek("orders/or1")).paymentStatus], [600, "credit", "advance"]);
  await assert.rejects(credit("cro", o1), "once");
  const paid = { update: "orders/or1", data: { paymentStatus: "paid" } };
  assert.equal(await tryCommit("cro", [paid]), 403, "it is paid in the credit book now");
  const o2 = await put("or2", { balanceStatus: "asked", balanceUpi: "x@okaxis" });
  await credit("cro", o2);
  assert.equal((await book("cro")).balance, 700);
  for (const more of [{ status: "Out for Delivery", balanceStatus: "" }, { balanceStatus: "cash", paymentStatus: "paid" }, { paymentStatus: "unpaid" }, { shopId: "cr2" }]) await assert.rejects(credit("cro", await put("or3", more)), JSON.stringify(more));
  assert.equal(await tryCommit("cro", [{ update: "orders/or3", data: { balanceStatus: "credit" } }]), 403, "never without the entry");
  const o4 = await put("or4", { phone: "9000000012" });
  await credit("cro", o4); // a new customer: the owner opens the book
  assert.deepEqual([(await book("cro", "9000000012")).balance, (await book("cro", "9000000012")).name], [100, "Kumar"]);
  await open("cro", { active: false }, "9000000013");
  await assert.rejects(credit("cro", await put("or5", { phone: "9000000013" })), /closed/);
  assert.equal((await peek("orders/or5")).balanceStatus, "due");
});

test("no internet: a credit bill is not kept for later", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = async () => { throw new TypeError("offline"); };
  try {
    await assert.rejects(sell("cr", "cr"), /internet/i);
  } finally {
    globalThis.fetch = real;
  }
});
