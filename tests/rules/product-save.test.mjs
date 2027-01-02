// Saving a product in My products sends only what the person changed, never an old stock count.
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { saveBill } from "../../lib/bills.js";
import { fetchListings, saveListing, saveListingPhoto } from "../../lib/shops.js";
import { as, peek, seed } from "../setup/emulator.mjs";
import { makeShop } from "../setup/shops.mjs";

const PATH = "shops/s/products/rice";
before(() => makeShop("s"));
const screen = async () => (await as("s", () => fetchListings("s", { signedIn: true }))).find((x) => x.id === "rice");
const sell = (qty) => as("s", () => saveBill("s", { lines: [{ name: "Ponni Rice", unit: "per kg", price: "60", qty, listingId: "rice", tracked: true }], payment: "cash" }));
const save = (old, change) => as("s", () => saveListing("s", { ...old, ...change }, old));

test("price, In stock, Shown, barcode, expiry and photo: each is saved, and a sale made meanwhile still counts", async () => {
  const old = await screen();
  let stock = 10;
  for (const change of [{ price: "62" }, { inStock: false }, { inStock: true }, { active: false }, { barcode: "8901" }, { expiry: "2027-12-31" }]) {
    await sell(0.5);
    stock -= 0.5;
    const saved = await save(old, change);
    assert.equal(Number(saved.stockQty), stock, `the screen gets the true count after ${JSON.stringify(change)}`);
    const now = await peek(PATH);
    assert.equal(now.stockQty, stock);
    for (const [k, v] of Object.entries(change)) if (v !== old[k]) assert.equal(now[k], v, k);
  }
  await sell(1);
  await as("s", () => saveListingPhoto("s", old, "data:image/png;base64,AAAA"));
  const now = await peek(PATH);
  assert.equal(now.stockQty, stock - 1);
  assert.ok(now.imageV);
  assert.equal(now.price, "62", "an old price on this screen does not come back either");
});

test("a stock number typed by the shop is saved; empty stops the counting", async () => {
  await save(await screen(), { stockQty: "25" });
  assert.equal((await peek(PATH)).stockQty, 25);
  await save(await screen(), { stockQty: "" });
  assert.equal((await peek(PATH)).stockQty, null);
  await save(await screen(), { stockQty: "0" });
  assert.equal((await peek(PATH)).stockQty, 0);
});

test("a product removed meanwhile does not come back; one added on another phone is not overwritten; a new one is complete", async () => {
  await assert.rejects(save({ ...(await screen()), id: "gone" }, { price: "5" }), /removed on another phone/);
  assert.equal(await peek("shops/s/products/gone"), null);
  await seed("shops/s/products/p1", { productId: "p1", name: "Dal", price: "90", stockQty: 7 });
  const pick = { productId: "p1", name: "Dal", unit: "1 kg", price: "100", category: "Dal & Pulses", inStock: true, active: true };
  await assert.rejects(as("s", () => saveListing("s", pick)), /already in your list/);
  assert.equal((await peek("shops/s/products/p1")).stockQty, 7);
  await as("s", () => saveListing("s", { ...pick, productId: "p2", code: "DA02" }));
  const p2 = await peek("shops/s/products/p2");
  assert.deepEqual([p2.name, p2.price, p2.stockQty, p2.code, p2.active], ["Dal", "100", null, "DA02", true]);
});
