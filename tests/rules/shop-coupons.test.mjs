// Coupons of each shop (agreed 2 January 2027, COMMON_APP_PLAN.md step K1): the shop admin makes them, the rules check every order.
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { checkCoupon, deleteCoupon, fetchCoupons, fetchShopOffers, saveCoupon } from "../../lib/coupons.js";
import { checkShopOrder } from "../../lib/orderCheck.js";
import { billHtml, orderBill, shopHeader } from "../../lib/billPrint.js";
import { OWNER, as, peek, peekAll, seed, tryCreate, tryDelete, tryRead, tryUpdate } from "../setup/emulator.mjs";
import { FULL, makeShop, makeTeam, orderOf, placeOrder } from "../setup/shops.mjs";

const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const NEW = { type: "amount", value: 20, maxDiscount: 0, minOrder: 0, firstOrderOnly: false, validTill: "", active: true, show: true, note: "" };
let n = 0;
/** An order of ₹120 (2 rice) + ₹30 delivery with this coupon and discount. */
const order = (shop, code, off, more = {}) => placeOrder("buyer1", `k${++n}`, orderOf("buyer1", shop, { couponCode: code, couponDiscount: off, total: 150 - off, ...more }));

before(async () => {
  await Promise.all([makeShop("s1"), makeShop("s2"), makeShop("wait", { status: "pending" })]);
  await makeTeam("manager", "s1", FULL);
  await seed("coupons/KVALL", { ...NEW });
});

test("the shop admin makes, changes, lists and removes a coupon", async () => {
  await as("s1", async () => {
    const c = await saveCoupon({ ...NEW, code: "save 20", show: true }, "s1");
    assert.equal(c.code, "SAVE20");
    await saveCoupon({ ...c, value: 25 }, "s1");
    assert.deepEqual((await fetchCoupons("s1")).map((x) => [x.code, x.value, x.show]), [["SAVE20", 25, true]]);
    await saveCoupon({ ...NEW, code: "GONE1" }, "s1");
    await deleteCoupon("GONE1", "s1");
    assert.equal((await fetchCoupons("s1")).length, 1);
    for (const [bad, why] of [[{ code: "AB" }, /3 letters/], [{ value: 0 }, /discount/], [{ type: "percent", value: 101 }, /100/]]) await assert.rejects(saveCoupon({ ...NEW, code: "BAD1", ...bad }, "s1"), why);
  });
  assert.ok((await peekAll("bin")).some((b) => b.label === "GONE1" && /shops\/s1\/coupons\/GONE1/.test(b.docs)), "a removed coupon goes to the Bin");
});

test("rules: only that shop's own admin and the Super Admin change coupons", async () => {
  for (const who of ["manager", "buyer1", "s2", "wait", null]) {
    assert.equal(await tryCreate(who, "shops/s1/coupons", "HACK1", NEW), 403, String(who));
    assert.equal(await tryUpdate(who, "shops/s1/coupons/SAVE20", { value: 99 }), 403, String(who));
    assert.equal(await tryDelete(who, "shops/s1/coupons/SAVE20"), 403, String(who));
    assert.equal(await tryRead(who, "shops/s1/coupons"), 403, `${who} cannot list all codes`);
  }
  assert.equal(await tryCreate("wait", "shops/wait/coupons", "EARLY1", NEW), 403, "a shop that is not approved yet");
  assert.equal(await tryCreate(OWNER, "shops/s2/coupons", "ADMIN1", NEW), 200);
  for (const bad of [{ value: 0 }, { value: -5 }, { value: "20" }, { type: "free" }, { type: "percent", value: 101 }, { minOrder: -1 }, { validTill: "soon" }, { active: "yes" }, { extra: 1 }])
    assert.equal(await tryCreate("s1", "shops/s1/coupons", "BADONE", { ...NEW, ...bad }), 403, JSON.stringify(bad));
  assert.equal(await tryCreate("s1", "shops/s1/coupons", "bad-code", NEW), 403);
});

test("buyers see only the coupons the shop shows, that are on and not over", async () => {
  await seed("shops/s2/coupons/OPEN1", NEW);
  await seed("shops/s2/coupons/SECRET", { ...NEW, show: false });
  await seed("shops/s2/coupons/OFF1", { ...NEW, active: false });
  await seed("shops/s2/coupons/OVER1", { ...NEW, validTill: day(-2) });
  assert.deepEqual((await fetchShopOffers("s2")).map((c) => c.code), ["ADMIN1", "OPEN1"]);
});

test("the buyer's check: the right shop's code, minimum, last day, first order", async () => {
  await seed("shops/s1/coupons/MIN200", { ...NEW, minOrder: 200 });
  await seed("shops/s1/coupons/TEN", { ...NEW, type: "percent", value: 10, maxDiscount: 15 });
  await seed("shops/s1/coupons/OLD1", { ...NEW, validTill: day(-2) });
  await seed("shops/s1/coupons/TODAY1", { ...NEW, validTill: day(0) });
  await seed("shops/s1/coupons/FIRST1", { ...NEW, firstOrderOnly: true });
  await as("fresh", async () => {
    assert.equal((await checkCoupon("save20", 120, "s1")).discount, 25);
    assert.equal((await checkCoupon("TEN", 120, "s1")).discount, 12);
    assert.equal((await checkCoupon("TEN", 900, "s1")).discount, 15);
    assert.equal((await checkCoupon("TODAY1", 120, "s1")).discount, 20);
    await assert.rejects(checkCoupon("KVALL", 120, "s1"), /not valid/, "Kadai Veedhi's code is not the shop's");
    await assert.rejects(checkCoupon("SAVE20", 120), /not valid/, "the shop's code is not Kadai Veedhi's");
    await assert.rejects(checkCoupon("SAVE20", 120, "s2"), /not valid/);
    await assert.rejects(checkCoupon("MIN200", 120, "s1"), /₹80 more/);
    await assert.rejects(checkCoupon("OLD1", 120, "s1"), /expired/);
    await checkCoupon("FIRST1", 120, "s1");
  });
  const o = (shop, more) => tryCreate("fresh", "orders", `f${++n}`, orderOf("fresh", shop, more));
  assert.equal(await o("s2"), 200);
  await as("fresh", () => checkCoupon("FIRST1", 120, "s1")); // an order at another shop does not count
  assert.equal(await o("s1"), 200);
  await seed(`orders/f${n}`, { ...(await peek(`orders/f${n}`)), status: "Cancelled" });
  await as("fresh", () => checkCoupon("FIRST1", 120, "s1")); // nor a cancelled one
  assert.equal(await o("s1"), 200);
  await assert.rejects(as("fresh", () => checkCoupon("FIRST1", 120, "s1")), /first order/);
});

test("rules: an order with a shop's coupon must follow that coupon", async () => {
  assert.equal(await order("s1", "SAVE20", 25), 200);
  assert.equal(await order("s1", "SAVE20", 25, { fulfilment: "pickup", paymentMethod: "UPI (pay now)", deliveryFee: 0, total: 95 }), 200, "Tick & Pick");
  assert.equal(await order("s1", "SAVE20", 26), 403, "a bigger discount");
  assert.equal(await order("s1", "TEN", 12), 200);
  assert.equal(await order("s1", "TEN", 15), 403, "more than 10%");
  assert.equal(await order("s1", "TEN", 15, { deliveryFee: 0, total: 785 }), 200, "10% of ₹800, but at most ₹15");
  assert.equal(await order("s1", "TEN", 16, { deliveryFee: 0, total: 784 }), 403, "over the maximum");
  assert.equal(await order("s1", "MIN200", 20), 403, "under the minimum order");
  assert.equal(await order("s1", "MIN200", 20, { deliveryFee: 0, total: 180 }), 200);
  assert.equal(await order("s1", "OLD1", 20), 403, "over");
  assert.equal(await order("s1", "TODAY1", 20), 200);
  assert.equal(await order("s2", "OFF1", 20), 403, "turned off");
  assert.equal(await order("s2", "SAVE20", 25), 403, "another shop's code");
  assert.equal(await order("s1", "KVALL", 20), 403, "Kadai Veedhi's code");
  assert.equal(await order("s1", "NOSUCH", 20), 403);
  assert.equal(await order("s1", "", 20), 403, "a discount with no code");
  assert.equal(await order("s1", "SAVE20", -25), 403);
  assert.equal(await order("s1", "SAVE20", 25, { mode: "products", deliveryBy: "kadai" }), 403, "not in All shops orders");
});

test("as before: no coupon, and Kadai Veedhi's own coupon", async () => {
  assert.equal(await placeOrder("buyer1", "p1", orderOf("buyer1", "s1")), 200);
  assert.equal(await placeOrder("buyer1", "p2", orderOf("buyer1", "s1", { mode: "products", deliveryBy: "kadai" })), 200);
  const own = (code) => {
    const { shopId, shopName, deliveryBy, ...o } = orderOf("buyer1", "x", { couponCode: code, couponDiscount: 20, total: 130 });
    return placeOrder("buyer1", `p${++n}x`, o);
  };
  assert.equal(await own("KVALL"), 200);
  assert.equal(await own("SAVE20"), 403);
});

test("the shop's price check and the bill agree with the discount", async () => {
  const o = { ...orderOf("buyer1", "s1", { couponCode: "SAVE20", couponDiscount: 25, total: 125 }), id: "abcdef" };
  o.items = JSON.parse(o.items).map((i) => ({ ...i, gstRate: "5" }));
  assert.deepEqual(checkShopOrder(o, [{ id: "rice", name: "Ponni Rice", price: "60" }]).notes, []);
  const paper = billHtml(orderBill(o, shopHeader({ shopName: "S", gstin: "33AAAAA0000A1Z5" })), "a4");
  assert.match(paper, /Discount<\/td><td class="r">- ₹25/);
  assert.match(paper, /₹90\.48/); // taxable value of 120 - 25 = 95 at 5%
});
