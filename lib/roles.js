// User roles (Admin -> Master -> 🔑 User roles, owner only).
// Staff roles are saved in the "masters" collection as kind "role": { name, perms: "orders,report,edit" }.
// The starter roles (ROLE_PRESETS in lib/staff.js) show until the owner saves a change to them.
// Shop, Buyer and Delivery rider access is fixed by the website - SITE_ROLES below explains it.
import { useEffect, useState } from "react";
import { loadMasters, saveMaster } from "./masters";
import { ROLE_PRESETS, STAFF_ACTIONS, STAFF_PERMS, fetchStaffList, isRiderOnly, saveStaff } from "./staff";

const slug = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const roleId = (name) => `r-${slug(name)}`;
const TABS = new Set(STAFF_PERMS.filter((p) => p.key !== "delivery").map((p) => p.key));
const ACTIONS = new Set(STAFF_ACTIONS.map((a) => a.key));
export const cleanPerms = (perms = []) => perms.filter((k) => TABS.has(k) || ACTIONS.has(k));
export const STAFF_ROLE_TABS = STAFF_PERMS.filter((p) => p.key !== "delivery");

/** Starter staff roles (not saved yet). The Delivery rider has its own fixed role. */
const STARTERS = ROLE_PRESETS.filter((p) => !p.perms.includes("delivery")).map((p, i) => ({ id: roleId(p.role), name: p.role, perms: p.perms, active: true, order: i, saved: false }));

/** Saved roles + the starter roles not saved yet. */
export function mergeRoles(masters = []) {
  const saved = masters.filter((m) => m.kind === "role").map((m) => ({ ...m, perms: cleanPerms(m.perms), saved: true }));
  const ids = new Set(saved.map((r) => r.id));
  return [...STARTERS.filter((r) => !ids.has(r.id)), ...saved].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
}

export async function loadRoles() {
  return mergeRoles(await loadMasters());
}

/** Staff roles for the Add / Edit staff form (active only). */
export function useStaffRoles() {
  const [roles, setRoles] = useState(STARTERS);
  useEffect(() => {
    let alive = true;
    loadRoles()
      .then((r) => alive && setRoles(r.filter((x) => x.active)))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return roles;
}

/** Saves a role. When the name or ticks change, staff with that role (old or new name) get the new ticks. Returns how many staff were updated. */
export async function saveRole(role, { oldName = "" } = {}) {
  const perms = cleanPerms(role.perms);
  const data = { kind: "role", name: role.name.trim(), perms, order: role.order ?? Date.now() % 1e9 };
  if (role.saved) await saveMaster({ id: role.id, ...data });
  else await saveMaster({ ...data, active: role.active !== false, createId: role.id || roleId(data.name) });
  const names = new Set([oldName, data.name].map((n) => n.trim().toLowerCase()).filter(Boolean));
  const staff = (await fetchStaffList()).filter((s) => !isRiderOnly(s.perms) && names.has((s.role || "").trim().toLowerCase()));
  for (const s of staff) {
    // keep the 🛵 Delivery tick if they also deliver
    await saveStaff({ ...s, role: data.name, perms: [...perms, ...(s.perms.includes("delivery") ? ["delivery"] : [])] });
  }
  return staff.length;
}

export const setRoleActive = (role, active) => (role.saved ? saveMaster({ id: role.id, active }) : saveMaster({ kind: "role", name: role.name, perms: role.perms, order: role.order, active, createId: role.id }));

/** What shops, buyers and delivery riders can do on the website (fixed). */
export const SITE_ROLES = [
  {
    key: "shop",
    emoji: "🏪",
    label: "Shop",
    who: "Partner shops that join from 'Sell on Kadai Veedhi'. You approve them in Users → Shops.",
    login: "Seller login (/seller) with mobile or email + password.",
    can: [
      "See and pack orders for their own shop, change order status",
      "Counter billing, Add stock, Sales & bills for their shop",
      "Add and edit their own products, prices, stock and photos",
      "Change their shop settings (name, address, timings, UPI)",
      "Shop as a customer",
    ],
    cannot: ["See other shops' orders or products", "Open Admin", "See customer list, reports of other shops or Kadai Veedhi's sales", "Change their plan or commission (you do this)"],
  },
  {
    key: "buyer",
    emoji: "🛒",
    label: "Buyer",
    who: "Customers who sign up on the website (mobile/email + password, or Continue with Google).",
    login: "Customer login on the website.",
    can: [
      "Browse products by shop or all products, search, offers",
      "Add to cart and order (cash / UPI on delivery)",
      "See their own orders and track delivery, cancel when allowed",
      "Send a shopping list, function orders, monthly list, reorder",
      "Save addresses, rate products, get notifications",
      "Use their Credit book (only when you open one for them)",
    ],
    cannot: ["See other people's orders or details", "Change prices or products", "Open Admin, seller or delivery screens"],
  },
  {
    key: "rider",
    emoji: "🛵",
    label: "Delivery rider",
    who: "Your delivery people. You add them in Users → Delivery riders.",
    login: "Delivery app (/delivery) with mobile number + password.",
    can: [
      "See only the deliveries given to them",
      "See pickup and drop address and customer phone",
      "Mark Picked up and Delivered, add delivery proof",
      "Record cash collected (you settle it in Users → Delivery riders)",
    ],
    cannot: ["Open Admin pages", "See other riders' deliveries", "Change prices, products or orders' items"],
  },
];
