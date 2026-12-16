// Order copy as plain text, for WhatsApp (free "click to chat" links - no paid API).
import { formatPrice, parsePrice } from "./price";

/** order: { id, name, phone, address, pincode, slot, payment, total, deliveryFee, items, location } */
export function orderCopyText(order, shopName = "Kadai Veedhi") {
  const no = String(order.id || "").slice(-6).toUpperCase();
  const lines = [];
  lines.push(`🛒 *${shopName}* - Order ${no ? `#${no}` : ""}`.trim());
  lines.push("");
  for (const it of order.items || []) {
    lines.push(`• ${it.qty || 1} × ${it.name} - ${formatPrice(parsePrice(it.price) * (it.qty || 1))}`);
    if (Array.isArray(it.comboItems) && it.comboItems.length) {
      lines.push(`   (${it.comboItems.map((c) => `${c.qty} × ${c.name}`).join(", ")})`);
    }
  }
  lines.push("");
  if (order.deliveryFee != null) lines.push(`Delivery: ${Number(order.deliveryFee) ? formatPrice(order.deliveryFee) : "FREE"}`);
  lines.push(`*Total: ${formatPrice(order.total)}*`);
  if (order.payment) lines.push(`Payment: ${order.payment}`);
  if (order.slot) lines.push(`Delivery slot: ${order.slot}`);
  lines.push("");
  if (order.name) lines.push(`👤 ${order.name}${order.phone ? ` · ${order.phone}` : ""}`);
  if (order.address) lines.push(`📍 ${order.address}${order.pincode ? ` - ${order.pincode}` : ""}`);
  if (order.location) lines.push(`🗺️ https://www.google.com/maps/search/?api=1&query=${order.location}`);
  lines.push("");
  lines.push("Thank you for shopping with us! 🙏");
  return lines.join("\n");
}

/** WhatsApp link (api.whatsapp.com keeps emoji intact; wa.me redirects and breaks some): to a number (10-digit Indian mobile) or, without one, WhatsApp's "send to..." picker. */
export function whatsappLink(text, mobile) {
  const digits = String(mobile || "").replace(/\D/g, "").slice(-10);
  const to = digits.length === 10 ? `91${digits}` : "";
  return `https://api.whatsapp.com/send?phone=${to}&text=${encodeURIComponent(text)}`;
}
