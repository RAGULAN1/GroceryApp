// The GST part of a month's report (components/seller/ProfitTab.jsx). It uses the GST details each bill was made with
// (lib/gstMode.js), not today's shop setting: bills made while GST was off are left out, and a bill keeps its own GSTIN.
import { gstSummary } from "./billPrint";
import { gstinOn, hasRate } from "./gstMode";
import { parsePrice } from "./price";

export const gstOfBill = (b, shop) => gstSummary({ shop: { gstin: gstinOn(b, shop) }, items: b.items, discount: b.discount });

/**
 * bills: the month's bills without cancelled ones. Returns
 *   groups - one for each GSTIN used: { gstin, bills, rows: [{ rate, taxable, cgst, sgst }], zero, noRate, gst }
 *            zero / noRate = sales of 0% items and of items with no rate (after the discount); they are never mixed
 *   off    - bills made without GST: { bills, total }
 *   gst    - CGST + SGST of all groups
 */
export function gstMonth(bills, shop) {
  const groups = new Map();
  const off = { bills: 0, total: 0 };
  for (const b of bills) {
    const gstin = gstinOn(b, shop);
    if (!gstin) {
      off.bills++;
      off.total += Number(b.total) || 0;
      continue;
    }
    if (!groups.has(gstin)) groups.set(gstin, { gstin, bills: 0, by: {}, zero: 0, noRate: 0 });
    const g = groups.get(gstin);
    g.bills++;
    for (const r of gstOfBill(b, shop)) {
      const row = (g.by[r.rate] ||= { rate: r.rate, taxable: 0, cgst: 0, sgst: 0 });
      row.taxable += r.taxable;
      row.cgst += r.cgst;
      row.sgst += r.sgst;
    }
    // the discount is shared over the items, as on the bill
    const amount = (i) => parsePrice(i.price) * (Number(i.qty) || 1);
    const gross = (b.items || []).reduce((s, i) => s + amount(i), 0);
    const part = gross > 0 ? (gross - (Number(b.discount) || 0)) / gross : 1;
    for (const i of b.items || []) {
      if (!hasRate(i.gstRate)) g.noRate += amount(i) * part;
      else if (Number(i.gstRate) === 0) g.zero += amount(i) * part;
    }
  }
  const list = [...groups.values()].map(({ by, ...g }) => {
    const rows = Object.values(by).sort((a, b) => a.rate - b.rate);
    return { ...g, rows, gst: rows.reduce((s, r) => s + r.cgst + r.sgst, 0) };
  });
  return { groups: list, off, gst: list.reduce((s, g) => s + g.gst, 0) };
}
