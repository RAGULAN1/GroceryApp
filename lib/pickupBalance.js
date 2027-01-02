// Tick & Pick "half now": the rest of the money (COMMON_APP_PLAN.md step C2b).
// order.balanceStatus: "due" (goods taken, rest not paid) -> "asked" (asked to pay online) -> "cash" / "upi" (paid) or "credit" (in the customer's credit book).
// Empty on orders collected before this step: the shop is never asked about those.
import { billText, orderBill, shopHeader } from "./billPrint";
import { SITE_URL } from "../constants/store";
import { formatPrice } from "./price";
import { DEFAULT_CLOSE_AT } from "./shops";

const isHalfNow = (o) => o.fulfilment === "pickup" && Number(o.advanceAmount) > 0;
const isOpen = (o) => ["due", "asked"].includes(o.balanceStatus);
export const balanceOf = (o) => Number(o.total) - Number(o.advanceAmount);

/** The pickup day is over: the shop's closing time of that day has passed. */
function dayOver(o, closeAt, now) {
  const [y, m, d] = String(o.deliveryDate || "").split("-").map(Number);
  const [h, min] = String(closeAt || DEFAULT_CLOSE_AT).split(":").map(Number);
  return !!d && now >= new Date(y, m - 1, d, h, min || 0);
}

/** The advance is received and the rest is still to be paid: the order shows the payment buttons. */
export const balanceOpen = (o) => isHalfNow(o) && o.paymentStatus === "advance" && o.status !== "Cancelled" && (o.status === "Delivered" ? isOpen(o) : !o.balanceStatus);
/** Goods taken, rest not paid by the end of the pickup day: the Dashboard asks what to do. */
export const balanceUnpaid = (o, closeAt, now = new Date()) => isHalfNow(o) && o.status === "Delivered" && isOpen(o) && dayOver(o, closeAt, now);
/** Packed, but nobody came on the pickup day. */
export const notCollected = (o, closeAt, now = new Date()) => o.fulfilment === "pickup" && ["Processing", "Out for Delivery"].includes(o.status) && dayOver(o, closeAt, now);

/** What to save when the customer takes the goods. */
export const collectedChanges = (o) => ({ status: "Delivered", ...(isHalfNow(o) && o.paymentStatus !== "paid" && !o.balanceStatus ? { balanceStatus: "due" } : {}) });

/** WhatsApp: the bill, what is paid, what is left and how to pay it (Tamil + English). */
export function askBalanceText(order, shop) {
  const no = `#${String(order.id).slice(-6).toUpperCase()}`;
  const paid = formatPrice(order.advanceAmount);
  const left = formatPrice(balanceOf(order));
  const page = `${SITE_URL}/login`;
  return [
    billText({ ...orderBill(order, shopHeader(shop, null, order)), payment: "" }),
    "",
    `✅ முன்பணம் பெற்றோம்: ${paid}`,
    `⏳ *மீதி செலுத்த வேண்டியது: ${left}*`,
    `UPI-ல் செலுத்த: ${page} → என் ஆர்டர்கள் → ${no}`,
    "",
    `✅ Advance received: ${paid}`,
    `⏳ *Balance to pay: ${left}*`,
    `Pay now by UPI: ${page} → My orders → ${no}`,
  ].join("\n");
}
