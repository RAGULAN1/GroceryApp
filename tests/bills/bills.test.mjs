// npm run test:bills            compares today's bills with the saved samples (tests/bills/samples)
// npm run test:bills -- --update   saves new samples. Only when a bill was changed on purpose.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { billHtml, billText, gstSummary, orderBill, shopHeader } from "../../lib/billPrint.js";
import { billLabel, billTotals, paymentLabel } from "../../lib/bills.js";

const UPDATE = process.env.KV_UPDATE === "1";
const DIR = join(import.meta.dirname, "samples");
mkdirSync(DIR, { recursive: true });

// counterBill() is inside a screen file that Node cannot load, so take just that function from it
const screen = readFileSync(join(import.meta.dirname, "../../components/seller/BillingTab.jsx"), "utf8").replaceAll("\r\n", "\n");
const source = screen.match(/export (function counterBill\([\s\S]*?\n\})\n/)?.[1];
assert.ok(source, "counterBill() was not found in BillingTab.jsx");
const counterBill = new Function("billLabel", "shopHeader", "paymentLabel", `return ${source}`)(billLabel, shopHeader, paymentLabel);

const plain = { id: "shop1", shopName: "Sri Murugan Stores", address: "12 Bazaar Street", area: "Pallipalayam", district: "Namakkal", pincode: "638008", mobile: "9876543210", fssai: "12345678901234", gstin: "" };
const gst = { ...plain, gstin: "33AAAAA0000A1Z5" };
const RICE = { name: "Ponni Rice", unit: "per kg", qty: 2, price: 60, gstRate: "5", hsn: "1006" };
const LOOSE = { name: "Toor Dal", unit: "per kg", qty: 0.75, weight: "750g", price: 150, gstRate: "5", hsn: "0713" };
const CLEANER = { name: "Floor Cleaner <1 L>", unit: "1 L", qty: 1, price: 118, gstRate: "18", hsn: "3402" };
const SALT = { name: "Salt", unit: "1 kg", qty: 1, price: 22, gstRate: "0", hsn: "2501" };
const SOAP = { name: "Soap", unit: "1 piece", qty: 3, price: 35 };
const bill = (items, more = {}) => ({ billNo: 42, createdAt: "2026-12-20T05:30:00.000Z", items, ...billTotals(items, more.discount), payment: "cash", cashGiven: 0, status: "paid", ...more });
const order = (more = {}) => ({
  id: "abcdef123456", name: "Kumar", phone: "9000000001", address: "5 Car Street, Pallipalayam", createdAt: "2026-12-20T05:30:00.000Z", status: "Placed",
  paymentMethod: "Cash on Delivery", selectedSlot: "9 AM - 12 PM · Tomorrow 21 Dec", items: [{ ...RICE, price: "60" }, { ...CLEANER, price: "₹118" }, { ...SOAP, price: "35" }], deliveryFee: 30, total: 373, ...more,
});

const CASES = {
  "counter-no-gst": counterBill(bill([RICE, SOAP], { cashGiven: 300 }), plain),
  "counter-gst": counterBill(bill([RICE, LOOSE, CLEANER, SALT, SOAP], { discount: 20, cashGiven: 500, customerName: "Anbu Hotel", customerPhone: "9000000002", customerGstin: "33BBBBB1111B1Z6" }), gst),
  "counter-gstin-no-taxable-items": counterBill(bill([SALT, SOAP], { payment: "upi" }), gst),
  "counter-credit": counterBill(bill([RICE], { payment: "credit", customerName: "Murugan", customerPhone: "9000000011" }), gst),
  "counter-cancelled": counterBill(bill([RICE], { status: "void" }), gst),
  "counter-offline": counterBill(bill([RICE], { billNo: null, offline: true, offlineNo: 3 }), gst),
  "order-delivery-gst": orderBill(order({ total: 353 }), shopHeader(gst)),
  "order-delivery-no-gst": orderBill(order(), shopHeader(plain)),
  "order-pickup": orderBill(order({ address: "PICKUP at Sri Murugan Stores", deliveryFee: 0, total: 343, paymentMethod: "UPI advance (half now)" }), shopHeader(gst)),
  "order-cancelled": orderBill(order({ status: "Cancelled" }), shopHeader(gst)),
  "order-buyers-copy": orderBill(order(), { name: gst.shopName, link: "https://kadaiveedhistore.com/shop?id=shop1" }),
  "order-kadai-veedhi": orderBill(order(), shopHeader(null, { shopName: "Kadai Veedhi", address: "Pallipalayam", phone: "9000000000", gstin: "33CCCCC2222C1Z7", fssai: "" })),
};

const same = (file, text) => {
  const path = join(DIR, file);
  if (UPDATE) return writeFileSync(path, text);
  assert.ok(existsSync(path), `No saved sample ${file}`);
  // Git may change the line ends on Windows; everything else must be the same
  assert.equal(text.replaceAll("\r\n", "\n"), readFileSync(path, "utf8").replaceAll("\r\n", "\n"), `${file} prints differently`);
};
for (const [name, b] of Object.entries(CASES))
  test(name, () => {
    for (const paper of ["58", "80", "a4"]) same(`${name}.${paper}.html`, billHtml(b, paper));
    same(`${name}.whatsapp.txt`, billText(b));
  });

test("every saved sample is still checked", () => {
  const want = Object.keys(CASES).flatMap((n) => [`${n}.58.html`, `${n}.80.html`, `${n}.a4.html`, `${n}.whatsapp.txt`]);
  assert.deepEqual(readdirSync(DIR).sort(), want.sort());
});

test("GST is taken out of the price, after the discount is shared", () => {
  // ₹105 at 5% and ₹118 at 18%, with a 10% discount: taxable 90 and 90
  const rows = gstSummary({ shop: gst, discount: 22.3, items: [{ price: 105, qty: 1, gstRate: "5" }, { price: 118, qty: 1, gstRate: "18" }] });
  const r2 = (n) => Math.round(n * 100) / 100;
  assert.deepEqual(rows.map((r) => [r.rate, r2(r.taxable), r2(r.cgst), r2(r.sgst)]), [[5, 90, 2.25, 2.25], [18, 90, 8.1, 8.1]]);
});

test("A1: a bill prints the same after the shop adds, changes or removes its GSTIN", () => {
  const print = (b, shop) => [billHtml(counterBill(b, shop), "58"), billText(counterBill(b, shop))];
  const other = { ...plain, gstin: "33DDDDD3333D1Z8" };
  // made before step A1: the GSTIN saved at the shop's first change is used
  assert.deepEqual(print(bill([RICE]), { ...gst, legacyGstin: "" }), print(bill([RICE]), plain));
  assert.deepEqual(print(bill([RICE]), { ...other, legacyGstin: gst.gstin }), print(bill([RICE]), gst));
  // made after it: the bill's own details are used
  const off = bill([RICE], { gstMode: "off", shopGstin: "" });
  const on = bill([RICE], { gstMode: "regular", shopGstin: gst.gstin });
  assert.deepEqual(print(off, gst), print(bill([RICE]), plain));
  for (const shop of [plain, other]) assert.deepEqual(print(on, shop), print(bill([RICE]), gst));
});
