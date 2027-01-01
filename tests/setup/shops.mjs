// Ready-made shops, people and products for the tests.
import { ALL_SHOP } from "../../lib/roles.js";
import { seed, tryCreate } from "./emulator.mjs";

export const FULL = ALL_SHOP;
export const BILLING_PACK = ALL_SHOP.filter((k) => k !== "orders:deliver");

export async function makeShop(id, more = {}) {
  await seed(`shops/${id}`, {
    ownerUid: id, status: "approved", shopName: `Shop ${id}`, ownerName: "Owner", mobile: "9876543210", address: "1 Bazaar Street", area: "Pallipalayam", district: "Namakkal",
    gstin: "", open: true, defaultDelivery: "self", role: "Full Pack", perms: FULL, createdAt: "2026-12-01T00:00:00.000Z", ...more,
  });
  await seed(`shops/${id}/products/rice`, { productId: "", name: "Ponni Rice", unit: "per kg", price: "60", category: "Grains", gstRate: "5", hsn: "1006", inStock: true, active: true, stockQty: 10 });
  await seed(`shops/${id}/products/soap`, { productId: "", name: "Soap", unit: "1 piece", price: "35", category: "Soaps & Body Wash", inStock: true, active: true, stockQty: null });
}

/** A Manager / Billing person of a shop. */
export const makeTeam = (uid, shopId, perms, more = {}) => seed(`shopTeam/${uid}`, { shopId, name: uid, role: "Billing", perms, active: true, ...more });

/** An online order with the same fields as app/checkout.jsx saves. */
export const orderOf = (buyer, shopId, more = {}) => ({
  name: "Kumar", phone: "9000000001", address: "5 Car Street", fulfilment: "delivery", paymentMethod: "Cash on Delivery", selectedSlot: "9 AM - 12 PM", status: "Placed",
  createdAt: new Date().toISOString(), userId: buyer, total: 150, deliveryFee: 30,
  items: JSON.stringify([{ id: `${shopId}~rice`, name: "Ponni Rice", unit: "per kg", price: "60", qty: 2, shopId }]),
  shopId, shopName: `Shop ${shopId}`, deliveryBy: "self", ...more,
});
export const placeOrder = (buyer, id, order) => tryCreate(buyer, "orders", id, order);
