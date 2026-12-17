// Order status message for WhatsApp, in Tamil + English (free wa.me link - the owner taps Send).
import { whatsappLink } from "./orderText";

const TEXT = {
  Placed: ["✅ Order received", "உங்கள் ஆர்டர் கிடைத்தது"],
  Processing: ["📦 Your order is being packed", "உங்கள் ஆர்டர் பேக் செய்யப்படுகிறது"],
  "Out for Delivery": ["🛵 Your order is on the way", "உங்கள் ஆர்டர் வழியில் உள்ளது"],
  Delivered: ["✅ Your order is delivered. Thank you!", "உங்கள் ஆர்டர் டெலிவரி ஆனது. நன்றி!"],
  Cancelled: ["❌ Your order is cancelled", "உங்கள் ஆர்டர் ரத்து செய்யப்பட்டது"],
};
const PICKUP = {
  "Out for Delivery": ["📦 Your order is ready - please collect it", "உங்கள் ஆர்டர் தயார் - வந்து எடுத்துச் செல்லுங்கள்"],
  Delivered: ["✅ Order collected. Thank you!", "ஆர்டர் எடுத்துச் செல்லப்பட்டது. நன்றி!"],
};

/** order: { id, name, total, selectedSlot, fulfilment, status }, shopName */
export function statusText(order, shopName = "Kadai Veedhi") {
  const st = order.status || "Placed";
  const [en, ta] = (order.fulfilment === "pickup" && PICKUP[st]) || TEXT[st] || TEXT.Placed;
  const no = String(order.id || "").slice(-6).toUpperCase();
  return [
    `🛒 *${shopName}* - Order #${no}`,
    "",
    `${ta}`,
    `${en}`,
    order.total ? `₹${order.total}${order.selectedSlot ? ` · ${order.selectedSlot}` : ""}` : "",
    "",
    order.name ? `வணக்கம் ${order.name} 🙏` : "",
  ]
    .filter((l, i, a) => l !== "" || a[i - 1] !== "")
    .join("\n")
    .trim();
}

export const statusWhatsApp = (order, shopName) => whatsappLink(statusText(order, shopName), order.phone);
