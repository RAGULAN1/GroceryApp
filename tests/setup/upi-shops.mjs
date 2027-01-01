// Shops with and without their own UPI ID, and a buyer with a full cart, for the step 0.3 screen tests.
import { open } from "./browser.mjs";
import { seed } from "./emulator.mjs";
import { BILLING_PACK, makeShop } from "./shops.mjs";

export const KV = "kadaiveedhi@okaxis";
export const PLACE = { district: "Namakkal", area: "Pallipalayam" };
export const SHOPS = {
  good: { upiId: "goodshop@okaxis" },
  none: { upiId: "" },
  bad: { upiId: "shop@" }, // typed wrongly
  pack: { upiId: "", perms: BILLING_PACK, role: "Billing Pack" }, // Tick & Pick only, no UPI ID
  packok: { upiId: "packok@ybl", perms: BILLING_PACK, role: "Billing Pack" },
  // changed by a test
  fixme: { upiId: "" },
  closed: { upiId: "", status: "blocked" },
};
export const NOTICE = "Add your UPI ID to accept UPI and Tick & Pick";
export const NOT_ONLINE = "This shop is not taking online orders now.";

export const makeAll = async () => {
  await seed("settings/store", { shopName: "Kadai Veedhi", upiId: KV, cashOnDelivery: true, upiOnDelivery: true, allowPickup: true, deliveryFee: 30, minOrder: 0 });
  await Promise.all(Object.entries(SHOPS).map(([id, more]) => makeShop(id, more)));
  await seed("shops/none/creditBook/9000000011", { name: "Murugan", phone: "9000000011", balance: 500, active: true, updatedAt: "2026-12-20T05:00:00.000Z" });
  await seed("shops/good/creditBook/9000000011", { name: "Murugan", phone: "9000000011", balance: 500, active: true, updatedAt: "2026-12-20T05:00:00.000Z" });
  await seed("shops/bad/creditBook/9000000011", { name: "Murugan", phone: "9000000011", balance: 500, active: true, updatedAt: "2026-12-20T05:00:00.000Z" });
  await seed("shops/none/bills/B-00001", { billNo: 1, createdAt: new Date().toISOString(), items: JSON.stringify([{ name: "Soap", unit: "1 piece", qty: 1, price: 35, amount: 35 }]), subtotal: 35, discount: 0, total: 35, payment: "upi", customerName: "", customerPhone: "", status: "paid", createdBy: "none" });
};

// ---------- a buyer at checkout ----------
export const item = (shopId, via = "shop") => ({ id: shopId ? `${shopId}~rice` : "d1", name: "Ponni Rice", price: "60", unit: "per kg", category: "Grains", qty: 3, ...(shopId ? { shopId, shopName: `Shop ${shopId}`, via } : {}) });
const ADDRESS = [{ id: "a1", label: "Home", name: "Kumar", phone: "9000000001", address: "5, Car Street", house: "5", street: "Car Street", ...PLACE, pincode: "638008", lat: 11.37, lng: 77.74 }];
export const buyer = (uid, items, path = "/checkout", more = {}) => open(path, { user: uid, storage: { kadai_cart: { items, savedAt: Date.now() }, kadai_addresses: ADDRESS, kv_location: PLACE }, ...more });
