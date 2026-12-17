// Free UPI payments (PLAN.md Part 6): a upi://pay link and a QR code with the amount filled in, paid
// straight to the shop's own UPI ID - no payment gateway, no fee. The owner taps "Mark as paid"
// after seeing the UPI alert on their phone.
import QRCode from "qrcode";

export const validUpiId = (v) => /^[A-Za-z0-9._-]{2,}@[A-Za-z][A-Za-z0-9]{1,}$/.test(String(v || "").trim());

/** upi://pay?... link. GPay, PhonePe, Paytm and BHIM open it with the amount filled in. */
export function upiLink({ upiId, name, amount, note }) {
  const p = new URLSearchParams({ pa: String(upiId).trim(), pn: String(name || "Kadai Veedhi").slice(0, 40), am: (Math.round(Number(amount) * 100) / 100).toFixed(2), cu: "INR", tn: String(note || "").slice(0, 50) });
  return `upi://pay?${p.toString().replace(/\+/g, "%20")}`;
}

/** QR code picture (data URL) for a UPI link - scan it with any UPI app. */
export const upiQr = (link) => QRCode.toDataURL(link, { margin: 1, width: 260, errorCorrectionLevel: "M" });

export const isUpiOrder = (paymentMethod) => /upi/i.test(String(paymentMethod || ""));
