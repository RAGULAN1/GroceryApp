// Free UPI payments (PLAN.md Part 6): a upi://pay link and a QR code with the amount filled in, paid
// straight to the shop's own UPI ID - no payment gateway, no fee. The owner taps "Mark as paid"
// after seeing the UPI alert on their phone.
import QRCode from "qrcode";

export const validUpiId = (v) => /^[A-Za-z0-9._-]{2,}@[A-Za-z][A-Za-z0-9]{1,}$/.test(String(v || "").trim());

/** A partner shop's own UPI ID, or "" when it has none or it is typed wrongly. Never Kadai Veedhi's. */
export const shopUpiId = (shop) => (validUpiId(shop?.upiId) ? String(shop.upiId).trim() : "");

/** True when a form may not save this UPI ID. An old wrong ID that is not being changed does not stop other changes. */
export const badNewUpiId = (next, old) => {
  const v = String(next || "").trim();
  return !!v && v !== String(old || "").trim() && !validUpiId(v);
};

/** What the buyer pays by UPI for an order: "half now" asks only the half while nothing is paid yet, else the total. */
export const upiAmountOf = (order) => (Number(order.advanceAmount) > 0 && order.paymentStatus === "unpaid" ? Number(order.advanceAmount) : Number(order.total));

/** upi://pay?... link. GPay, PhonePe, Paytm and BHIM open it with the amount filled in. */
export function upiLink({ upiId, name, amount, note }) {
  const p = new URLSearchParams({ pa: String(upiId).trim(), pn: String(name || "Kadai Veedhi").slice(0, 40), am: (Math.round(Number(amount) * 100) / 100).toFixed(2), cu: "INR", tn: String(note || "").slice(0, 50) });
  return `upi://pay?${p.toString().replace(/\+/g, "%20")}`;
}

/** QR code picture (data URL) for a UPI link - scan it with any UPI app. */
export const upiQr = (link) => QRCode.toDataURL(link, { margin: 1, width: 260, errorCorrectionLevel: "M" });

export const isUpiOrder = (paymentMethod) => /upi/i.test(String(paymentMethod || ""));
