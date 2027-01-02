// The sample GST bill in Shop settings (components/seller/GstSample.jsx). Nothing is saved.
import { shopHeader } from "./billPrint";
import { hasRate } from "./gstMode";
import { parsePrice } from "./price";

/** One product for each GST rate the shop uses (4 at most), and one without a rate if there is any. */
export function sampleBill(shop, gstin, listings) {
  const ready = (listings || []).filter((x) => x.active !== false && parsePrice(x.price) > 0);
  const byRate = new Map();
  for (const x of ready) if (hasRate(x.gstRate) && !byRate.has(Number(x.gstRate))) byRate.set(Number(x.gstRate), x);
  const picked = [...byRate.entries()].sort((a, b) => b[0] - a[0]).slice(0, 4).map(([, x]) => x);
  const none = ready.find((x) => !hasRate(x.gstRate));
  const example = !picked.some((x) => Number(x.gstRate) > 0);
  const items = [
    ...(example ? [{ name: "Example item", unit: "1 piece", price: "105", gstRate: "5", hsn: "1234" }] : []),
    ...picked,
    ...(none ? [none] : []),
  ].map((x) => ({ name: x.name, unit: x.unit || "", qty: 1, price: parsePrice(x.price), ...(hasRate(x.gstRate) ? { gstRate: String(x.gstRate), hsn: x.hsn || "" } : {}) }));
  const total = Math.round(items.reduce((s, i) => s + i.price, 0) * 100) / 100;
  return {
    example,
    noRate: none?.name || "",
    bill: { title: "Bill", number: "SAMPLE", date: new Date().toISOString(), shop: shopHeader(shop, null, { gstMode: "regular", shopGstin: gstin }), customer: {}, items, subtotal: total, discount: 0, total, payment: "Cash" },
  };
}
