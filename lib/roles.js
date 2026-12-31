// User roles (Admin -> Master -> 🔑 User roles, owner only).
// Roles are saved in the "masters" collection as kind "role":
//   { name, parent: "" (staff) | "shop" | "rider", perms: "orders,report,edit" }
// The starter roles below show until the owner saves a change to them.
// Each shop / rider / staff member gets a role (+ the owner can tick or untick boxes just for them):
//   staff: staff/<uid>.perms (Admin pages + edit / delete)
//   rider: staff/<uid>.perms = ["delivery", ...rider ticks]
//   shop:  shops/<id>.perms (shop pages + add / edit / remove). A shop with no perms yet has everything.
// firestore.rules checks the same ticks, so a hidden button cannot be used another way.
import { useEffect, useState } from "react";
import { loadMasters, saveMaster } from "./masters";
import { RIDER_KEYS, RIDER_PERMS, ROLE_PRESETS, STAFF_ACTIONS, STAFF_PERMS, fetchStaffList, isRiderOnly, saveStaff } from "./staff";
import { adminUpdateShop, fetchAllShops } from "./shops";
import { fetchAllTeam, saveMember } from "./shopTeam";

const slug = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/**
 * Shop screen pages (/shop). Each page has its own Add / Edit / Remove ticks ("products:add" ...);
 * acts = the ones that mean something on that page (the others show greyed out).
 */
export const SHOP_PAGES = [
  // "deliver" = home-delivery online orders + the shop's items in "Kadai Veedhi - All shops" (Full Pack).
  // Without it the shop shows online for Tick & Pick only (buyer collects at the shop). A shop-level tick, never a team tick.
  { key: "orders", label: "Orders", help: "See their orders. Edit = accept, change status, who delivers, mark paid", acts: ["edit", "deliver"] },
  { key: "billing", label: "Counter billing", help: "Add = make bills for walk-in customers. Edit = cancel a bill", acts: ["add", "edit"] },
  { key: "stock", label: "Add stock", help: "Add = add new stock that came in", acts: ["add"] },
  { key: "sales", label: "Sales & bills", help: "See sales, old bills and the month's profit. Add = add expenses (rent, EB, salary)", acts: ["add"] },
  { key: "products", label: "My products", help: "Add new products, Edit prices / stock / photos, Remove (goes to your Bin)", acts: ["add", "edit", "remove"] },
  { key: "master", label: "Master", help: "Categories, types, brands, quantities to make new products", acts: ["add", "edit", "remove"] },
  { key: "settings", label: "Shop settings", help: "See shop details. Edit = change details, timings, delivery, UPI", acts: ["edit"] },
];
export const ACTS = [
  { key: "add", label: "Add", emoji: "➕" },
  { key: "edit", label: "Edit", emoji: "✏️" },
  { key: "remove", label: "Remove", emoji: "🗑" },
  { key: "deliver", label: "Delivery", emoji: "🚚" },
];
/** Ticks that belong to the shop (its plan), not to one team member. */
export const SHOP_ONLY_TICKS = ["orders:deliver"];
/** Old (first version) shop ticks: one Add / Edit / Remove for every page. */
export const SHOP_ACTIONS = [
  { key: "add", label: "➕ Can add", help: "Add new products" },
  { key: "edit", label: "✏️ Can edit", help: "Change products, prices, stock, photos, order status" },
  { key: "remove", label: "🗑 Can remove", help: "Remove products (they go to your Bin)" },
];
export { RIDER_PERMS, RIDER_KEYS };

export const ROLE_TYPES = {
  staff: { label: "Staff", emoji: "🧑‍💼", pages: STAFF_PERMS.filter((p) => p.key !== "delivery"), actions: STAFF_ACTIONS, pagesTitle: "Pages they can open in Admin", actionsTitle: "What they can do there" },
  shop: { label: "Shop", emoji: "🏪", pages: SHOP_PAGES, actions: [], perPage: true, pagesTitle: "Pages the shop can open - and what it can do on each", actionsTitle: "" },
  rider: { label: "Delivery rider", emoji: "🛵", pages: RIDER_PERMS, actions: [], pagesTitle: "What the rider can do", actionsTitle: "" },
  // a shop's own Manager / Billing person (shop screen -> Settings -> My team); never more than the shop's plan
  team: { label: "Shop team", emoji: "👥", pages: SHOP_PAGES, actions: [], perPage: true, pagesTitle: "Pages this person can open in the shop screen - and what they can do on each", actionsTitle: "" },
};
/**
 * Plain words for every tick (Master -> User roles, Edit shop, Riders): one sentence per tick box.
 * The saved keys stay the same ("orders", "orders:edit", "edit", "r-cash" ...).
 */
export const PLAIN = {
  // shop screen pages (shop plans + shop team)
  orders: "See orders",
  "orders:edit": "Accept orders, change status and mark paid",
  "orders:deliver": "Home-delivery online orders + items in \"Kadai Veedhi - All shops\" (without it: Tick & Pick only)",
  billing: "Open counter billing",
  "billing:add": "Make counter bills",
  "billing:edit": "Cancel counter bills",
  stock: "Open Add stock",
  "stock:add": "Add new stock that came in",
  sales: "See sales, old bills and the month's profit",
  "sales:add": "Add shop expenses (rent, EB, salary, other)",
  products: "See products and suppliers",
  "products:add": "Add new products",
  "products:edit": "Change prices, stock, photos and suppliers",
  "products:remove": "Remove products and suppliers",
  master: "See categories, types, brands and quantities",
  "master:add": "Add categories, types, brands and quantities",
  "master:edit": "Edit categories, types, brands and quantities",
  "master:remove": "Remove categories, types, brands and quantities",
  settings: "See shop details",
  "settings:edit": "Change shop details, timings, delivery and UPI",
  // Kadai Veedhi staff
  dashboard: "See the dashboard and low stock",
  prices: "See prices",
  combos: "See combo offers",
  customers: "See customers (names and phones)",
  report: "See sales reports",
  edit: "Add and change things on the pages above",
  delete: "Remove things (they go to the Bin)",
  // delivery riders
  "r-pickup": "Mark orders picked up",
  "r-deliver": "Mark delivered with the customer's code",
  "r-photo": "Finish with a photo when there is no code",
  "r-cash": "Collect cash from customers",
  "r-call": "Call the customer and the shop",
  "r-done": "See today's delivered list",
};
/** Staff "orders" / "products" mean the Admin pages; the shop words above are for the shop screen. */
const STAFF_PLAIN = { orders: "See orders and change their status", products: "See products" };
/** The tick boxes of one role type, in order: [{ key, label }] (a page, then its actions). */
export function tickList(type) {
  const def = ROLE_TYPES[type];
  if (def.perPage)
    return SHOP_PAGES.flatMap((p) => [p.key, ...p.acts.map((a) => `${p.key}:${a}`)])
      .filter((key) => type !== "team" || !SHOP_ONLY_TICKS.includes(key))
      .map((key) => ({ key, label: PLAIN[key] || key }));
  return [...def.pages, ...def.actions].map((p) => ({ key: p.key, label: (type === "staff" && STAFF_PLAIN[p.key]) || PLAIN[p.key] || p.label }));
}
const pageWith = (page, acts) => [page, ...acts.map((a) => `${page}:${a}`)];
export const ALL_SHOP = SHOP_PAGES.flatMap((p) => pageWith(p.key, p.acts));
const STARTERS = {
  staff: ROLE_PRESETS.filter((p) => !p.perms.includes("delivery")).map((p) => [p.role, p.perms]),
  // Shop plans (owner's decision 2026-12-25). Shops already saved keep their own ticks.
  //   Billing Pack = billing, stock, products, suppliers, master, settings, team, reports + online Tick & Pick orders only
  //   Full Pack    = everything + home-delivery online orders + items in "Kadai Veedhi - All shops"
  shop: [
    ["Trial", ALL_SHOP],
    ["Billing Pack", ALL_SHOP.filter((k) => k !== "orders:deliver")],
    ["Full Pack", ALL_SHOP],
  ],
  rider: [
    ["Delivery rider", RIDER_KEYS],
    ["No cash rider", RIDER_KEYS.filter((k) => k !== "r-cash")],
  ],
  // Shop team: Manager = everything the plan allows except changing shop details; Billing = counter bills + sales
  team: [
    ["Manager", ALL_SHOP.filter((k) => k !== "settings:edit" && !SHOP_ONLY_TICKS.includes(k))],
    ["Billing", ["billing", "billing:add", "sales"]],
  ],
};

export const roleId = (type, name) => (type === "staff" ? `r-${slug(name)}` : `r-${type}-${slug(name)}`);
/** Old shop ticks (global "add" / "edit" / "remove") -> per page ("products:add" ...). */
export function expandShopPerms(perms = []) {
  if (perms.some((k) => k.includes(":"))) return perms;
  const out = perms.filter((k) => SHOP_PAGES.some((p) => p.key === k));
  for (const p of SHOP_PAGES) if (perms.includes(p.key)) for (const a of p.acts) if (perms.includes(a) || (p.key === "settings" && a === "edit") || (p.key === "orders" && a === "deliver")) out.push(`${p.key}:${a}`);
  return out;
}
export function cleanPerms(type, perms = []) {
  if (type === "shop" || type === "team") {
    const ok = new Set(ALL_SHOP);
    const ex = expandShopPerms(perms);
    // an action needs its page ticked
    return [...new Set(ex)].filter((k) => ok.has(k) && (!k.includes(":") || ex.includes(k.split(":")[0])) && (type !== "team" || !SHOP_ONLY_TICKS.includes(k)));
  }
  const ok = new Set([...ROLE_TYPES[type].pages, ...ROLE_TYPES[type].actions].map((p) => p.key));
  return [...new Set(perms)].filter((k) => ok.has(k));
}
const starters = (type) => STARTERS[type].map(([name, perms], i) => ({ id: roleId(type, name), kind: "role", parent: type === "staff" ? "" : type, name, perms, active: true, order: i, saved: false }));

/** Saved roles of one type + its starter roles not saved yet. */
export function mergeRoles(masters = [], type = "staff") {
  const mine = masters.filter((m) => m.kind === "role" && (m.parent || "staff") === type);
  const ids = new Set(mine.map((r) => r.id));
  const saved = mine.filter((m) => !m.gone).map((m) => ({ ...m, perms: cleanPerms(type, m.perms), saved: true }));
  return [...starters(type).filter((r) => !ids.has(r.id)), ...saved].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
}

/** { staff: [...], shop: [...], rider: [...] } */
export async function loadAllRoles() {
  const m = await loadMasters();
  return Object.fromEntries(Object.keys(ROLE_TYPES).map((t) => [t, mergeRoles(m, t)]));
}

/** Active roles of one type, for the role buttons in the Staff / Rider / Shop forms. */
export function useRoles(type) {
  const [roles, setRoles] = useState(() => starters(type));
  useEffect(() => {
    let alive = true;
    loadMasters()
      .then((m) => alive && setRoles(mergeRoles(m, type).filter((x) => x.active)))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [type]);
  return roles;
}
/** Old name kept for the staff form. */
export const useStaffRoles = () => useRoles("staff");

const same = (a, b) => (a || "").trim().toLowerCase() === (b || "").trim().toLowerCase();

/** A person's role name. Older shops / riders without one are "Full shop" / "Delivery rider". */
// (shop team members always have a role name)
export const roleOf = (type, p) => String(p?.role || (type === "shop" ? "Full shop" : type === "rider" ? "Delivery rider" : "")).trim();

/** People of a type who have one of these role names: [{ id, raw }] */
export async function peopleWithRole(type, names) {
  if (type === "team") return (await fetchAllTeam()).filter((m) => names.some((n) => same(m.role, n))).map((m) => ({ id: m.uid, raw: m }));
  if (type === "shop") return (await fetchAllShops()).filter((s) => names.some((n) => same(roleOf("shop", s), n))).map((s) => ({ id: s.id, raw: s }));
  const staff = (await fetchStaffList()).filter((s) => (type === "rider" ? isRiderOnly(s.perms) : !isRiderOnly(s.perms)) && names.some((n) => same(roleOf(type, s), n)));
  return staff.map((s) => ({ id: s.uid, raw: s }));
}

/** Gives one shop / rider / staff member a role name + ticks. */
export async function assignRole(type, person, role, perms) {
  if (type === "shop") return adminUpdateShop(person.id, { role, perms: cleanPerms("shop", perms) });
  if (type === "team") return saveMember({ ...person, role, perms: cleanPerms("team", perms) });
  const s = person;
  if (type === "rider") return saveStaff({ ...s, role, perms: ["delivery", ...cleanPerms("rider", perms)] });
  // staff: keep the 🛵 Delivery tick if they also deliver
  return saveStaff({ ...s, role, perms: [...cleanPerms("staff", perms), ...(s.perms.includes("delivery") ? ["delivery"] : [])] });
}

/** Saves a role. Everyone with that role (old or new name) gets the new ticks. Returns how many were updated. */
export async function saveRole(type, role, { oldName = "" } = {}) {
  const perms = cleanPerms(type, role.perms);
  const data = { kind: "role", parent: type === "staff" ? "" : type, name: role.name.trim(), perms, order: role.order ?? Date.now() % 1e9 };
  if (role.saved) await saveMaster({ id: role.id, ...data });
  else await saveMaster({ ...data, active: role.active !== false, createId: role.id || roleId(type, data.name) });
  const people = await peopleWithRole(type, [oldName, data.name].filter((n) => n.trim()));
  for (const p of people) await assignRole(type, p.raw, data.name, perms);
  return people.length;
}

export const setRoleActive = (role, active) =>
  role.saved ? saveMaster({ id: role.id, active }) : saveMaster({ kind: "role", parent: role.parent || "", name: role.name, perms: role.perms, order: role.order, active, createId: role.id });

/** What a shop may do: a page ("products") or a page action ("products:add"). Shops without ticks yet may do everything. */
/** Full Pack: the shop takes home-delivery online orders and is in "Kadai Veedhi - All shops". Else Tick & Pick only. */
export function shopDelivers(shop) {
  const p = shop?.perms;
  return !Array.isArray(p) || expandShopPerms(p).includes("orders:deliver");
}
export function shopCan(shop, key) {
  if (shop?.superView) return true; // the Super Admin sees every page of any shop
  const p = shop?.perms;
  const planOk = !Array.isArray(p) || expandShopPerms(p).includes(key);
  // a shop team member: the plan AND their own ticks (shop-only ticks come from the plan alone)
  return planOk && (!shop?.team || SHOP_ONLY_TICKS.includes(key) || (shop.team.perms || []).includes(key));
}
/** Short text of a shop's ticks, e.g. "Orders (Edit), My products (Add, Edit, Remove)". */
export const shopPermsText = (perms = []) =>
  SHOP_PAGES.filter((p) => perms.includes(p.key))
    .map((p) => {
      const a = ACTS.filter((x) => perms.includes(`${p.key}:${x.key}`)).map((x) => x.label);
      return `${p.label} (${a.length ? a.join(", ") : "view"})`;
    })
    .join(", ");
/** What a rider may do. A rider without rider ticks yet (older riders) may do everything. */
export function riderCan(perms = [], key) {
  return !perms.some((k) => RIDER_KEYS.includes(k)) || perms.includes(key);
}

/** Buyers: fixed by the website (shown in Master -> User roles). */
export const BUYER_ROLE = {
  who: "Customers who sign up on the website (mobile/email + password, or Continue with Google).",
  can: [
    "Browse products by shop or all products, search, offers",
    "Add to cart and order (cash / UPI on delivery)",
    "See their own orders and track delivery, cancel when allowed",
    "Send a shopping list, function orders, monthly list, reorder",
    "Save addresses, rate products, get notifications",
    "Use their Credit book (only when you open one for them)",
  ],
  cannot: ["See other people's orders or details", "Change prices or products", "Open Admin, shop or delivery screens"],
};
