// Starting text for the About and policy pages, filled in from the shop settings.
// The admin can replace any of these in Admin -> Store. When a box is left empty,
// the website shows this default text.
//
// Plain-text format: a line starting with "## " is a heading, "- " is a bullet point.
import { deliveryFeeFor, paymentMethodsOf, pincodesOf, ratesOf, slotsOf } from "./storeSettings";

const or = (value, fallback) => (value && String(value).trim() ? String(value).trim() : fallback);

function contactLines(s) {
  const lines = [];
  if (s.phone) lines.push(`- Phone: ${s.phone}`);
  if (s.whatsapp) lines.push(`- WhatsApp: +${String(s.whatsapp).replace(/^\+/, "")}`);
  if (s.email) lines.push(`- Email: ${s.email}`);
  if (s.address) lines.push(`- Address: ${s.address}`);
  return lines.length ? lines.join("\n") : "- Use the Contact page on this website.";
}

export function defaultAbout(s) {
  return `## Welcome to ${s.shopName}
${s.shopName} is an online grocery store in Tamil Nadu. ${or(s.tagline, "")}

We stock everyday grocery essentials - rice, dal, atta, millets, nuts & dry fruits, oils, masala, pickles, packed foods, snacks, beverages, soaps and household cleaning products - and deliver them to your door in the time slot you choose. We work fully online - order anytime from your phone or computer.

## Why shop with us
- Good quality staples and trusted brands, carefully stored
- Delivery in about ${or(s.deliveryTime, "2 hours")}, in a slot that suits you
- Pay when your order arrives - ${paymentMethodsOf(s).map((m) => m.label.toLowerCase()).join(" or ")}
- Easy online ordering, in English or Tamil

## Contact us
${contactLines(s)}`;
}

export function defaultDeliveryPolicy(s) {
  const pins = pincodesOf(s);
  const slots = slotsOf(s);
  const fee = deliveryFeeFor(s, 0);
  return `## Where we deliver
${pins.length ? `We currently deliver to these pincodes: ${pins.join(", ")}. If your pincode is not listed, please contact us.` : "We deliver within our delivery area. If you are not sure whether we deliver to you, please contact us before ordering."}

## Delivery slots
You choose a delivery slot at checkout:
${slots.map((x) => `- ${x}`).join("\n")}
We aim to deliver within about ${or(s.deliveryTime, "2 hours")} of your order, inside the slot you selected. During heavy rain, festivals or other unexpected situations, delivery may be delayed; we will contact you if that happens.

## Delivery charges
${
  s.distanceDelivery && ratesOf(s).length
    ? `The delivery charge depends on the distance from our dispatch point to your address (shown at checkout before you order):\n${ratesOf(s).map((r, i, all) => `- ${i === 0 ? "Up to" : `${all[i - 1].upToKm} to`} ${r.upToKm} km: ₹${r.perKm} per km`).join("\n")}${s.minDeliveryCharge > 0 ? `\n- Minimum delivery charge: ₹${s.minDeliveryCharge}` : ""}${s.maxDeliveryKm > 0 ? `\n- We deliver up to ${s.maxDeliveryKm} km` : ""}`
    : `- Delivery fee: ₹${fee} per order`
}${s.freeDeliveryAbove > 0 ? `\n- Free delivery on orders of ₹${s.freeDeliveryAbove} or more` : ""}${s.minOrder > 0 ? `\n- Minimum order value: ₹${s.minOrder}` : ""}

## At delivery
Please check your items when they arrive. Payment is collected at delivery (${paymentMethodsOf(s).map((m) => m.label.toLowerCase()).join(" or ")}).

## Questions
${contactLines(s)}`;
}

export function defaultRefundPolicy(s) {
  return `## Cancelling an order
You can cancel your order before it is out for delivery. Please contact us as soon as possible with your order number. Since you pay at delivery, there is nothing to refund for a cancelled order.

## Damaged, wrong or missing items
If an item is damaged, expired, wrong or missing, please tell us within 24 hours of delivery and share a photo if possible. We will replace the item or refund its price.

## Refunds
Refunds are paid in cash or by UPI, usually within 3 working days after we confirm the problem. If you paid in advance by UPI, the refund goes back to the same UPI ID.

## What we cannot take back
For hygiene reasons, we cannot take back opened or used products (for example food packets, nuts, masala or pickles once the seal is opened), unless they were damaged, expired or spoiled when delivered.

## Contact
${contactLines(s)}`;
}

/** Separate Cancellation page (Consumer Protection (E-Commerce) Rules, 2020). */
export function defaultCancellationPolicy(s) {
  return `## Cancelling your order
- You can cancel your order yourself in My orders while it is still "Placed" (before the shop starts packing).
- After packing has started, please call or WhatsApp us with your order number - we will cancel it if it has not left the shop.
- There is no cancellation fee.

## If you already paid by UPI
If you paid in advance by UPI and the order is cancelled, we return the full amount to the same UPI ID within 3 working days.

## When we cancel
We may cancel an order if items are out of stock or we cannot deliver to your address. We will call you first, and any advance payment is returned in full.

## Contact
${contactLines(s)}`;
}

/** Grievance Officer page (required by the Consumer Protection (E-Commerce) Rules, 2020). */
export function defaultGrievance(s) {
  const name = s.grievanceName || s.ownerName || "[Grievance Officer name]";
  const phone = s.grievancePhone || s.phone || "[phone]";
  const email = s.grievanceEmail || s.email || "[email]";
  return `If you have a complaint about an order, a product, a payment or this website, please contact our Grievance Officer.

## Grievance Officer
- Name: ${name}
- Phone: ${phone}
- Email: ${email}
- Address: ${s.address || "[shop address], Pallipalayam, Namakkal, Tamil Nadu"}
- Hours: ${s.hours || "9 AM - 9 PM, all days"}

## How we handle complaints
- We acknowledge your complaint within 48 hours.
- We resolve it within one month of receiving it.
- Please share your order number and, if possible, a photo.

## Seller details
${s.shopName}${s.gstin ? ` · GSTIN ${s.gstin}` : ""}${s.fssai ? ` · FSSAI ${s.fssai}` : ""}`;
}

export function defaultPrivacyPolicy(s) {
  return `This Privacy Policy explains how ${s.shopName}${s.ownerName ? ` (run by ${s.ownerName})` : ""} collects and uses your information when you use this website.

## What we collect
- Your name, email address and password when you create an account (your password is handled securely by Google Firebase; we never see it)
- Your phone number and delivery address when you place an order
- Your order details: items, amounts, delivery slot and payment method

## How we use it
- To deliver your orders and contact you about them
- To show you your order history
- To improve our products and service

We do not sell or rent your personal information to anyone. We share your details only with the people who need them to fulfil your order, or when the law requires it:
- Partner shops: when you order from a partner shop (or your Kadai Veedhi order includes a partner shop's items), that shop sees your name, phone number, delivery address and the items it must pack. Shops may use these details only for your order.
- Delivery person: the person delivering your order gets your name, phone number, address and map pin.

## Notifications
If you tap "Turn on notifications", your browser gives us a notification address for your phone or computer. We use it only to send order updates (placed, packed, on the way, delivered) and occasional offers. Notifications are sent through our sender on Cloudflare (Cloudflare, Inc.), which keeps only that notification address and your account ID - not your name, phone or address. The message text is encrypted for your device. You can turn notifications off at any time in your browser or phone settings.

## Where it is stored
Your account and orders are stored securely on Google Firebase. Saved delivery addresses are kept on your own device.

## Partner shops (sellers)
Shop owners' business details (shop name, owner name, phone, address, FSSAI and GST numbers) are stored on Google Firebase and shown to customers where needed. Counter bills that a shop makes in its Billing screen are private to that shop - not even Kadai Veedhi can see them.

## Your choices
You can ask us to correct or delete your account and personal information at any time by contacting us.

## Contact
${contactLines(s)}`;
}

export function defaultTerms(s) {
  return `By using the ${s.shopName} website and placing orders, you agree to these terms.

## Orders
- Placing an order is a request to buy. We confirm it when we start preparing it.
- If an item is out of stock, we may deliver the rest of your order and contact you about the missing item.

## Prices
- Prices are in Indian Rupees (₹) and include applicable taxes.
- Prices and availability may change without notice. You pay the price shown when you placed the order.

## Payment
Payment is collected at delivery: ${paymentMethodsOf(s).map((m) => m.label.toLowerCase()).join(" or ")}.

## Delivery, cancellation and refunds
Please see our Delivery Policy and our Refund & Cancellation Policy.

## Your account
Keep your password safe. You are responsible for orders placed from your account.

## About us
${s.shopName}${s.ownerName ? `, run by ${s.ownerName}` : ""}${s.address ? `, ${s.address}` : ""}.${s.gstin ? ` GSTIN: ${s.gstin}.` : ""}

## Contact
${contactLines(s)}`;
}

/** Page text for each policy key: the admin's own text, or the default draft. */
export const POLICY_PAGES = {
  about: { title: "About Us", field: "aboutText", make: defaultAbout },
  delivery: { title: "Delivery Policy", field: "deliveryPolicy", make: defaultDeliveryPolicy },
  refund: { title: "Refund & Cancellation Policy", field: "refundPolicy", make: defaultRefundPolicy },
  cancellation: { title: "Cancellation Policy", field: "cancellationPolicy", make: defaultCancellationPolicy },
  privacy: { title: "Privacy Policy", field: "privacyPolicy", make: defaultPrivacyPolicy },
  grievance: { title: "Grievance Officer", field: "grievanceText", make: defaultGrievance },
  terms: { title: "Terms & Conditions", field: "termsText", make: defaultTerms },
};

export function pageText(key, settings) {
  const page = POLICY_PAGES[key];
  const own = settings[page.field];
  return own && own.trim() ? own : page.make(settings);
}
